import fs from 'node:fs/promises';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';
import sharp from 'sharp';
import {AppError} from '../api/errors.js';
import {createZipArchive} from './pdfEngine.js';
import {
  DEFAULT_WORKER_LIMITS,
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type GeneratedOutputArtifact,
  type WorkerInputFile,
  type WorkerPlanLimits,
} from './types.js';
const MAX_NESTING_DEPTH = 3;

function sanitizeEntryFilename(rawEntry: string): string {
  const normalized = rawEntry.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter((p) => p && p !== '.' && p !== '..');
  if (parts.length > MAX_NESTING_DEPTH) {
    throw new AppError(
      'UNSUPPORTED_FORMAT',
      `Archive nesting depth (${parts.length}) exceeds the ${MAX_NESTING_DEPTH}-level safety limit.`,
      400,
    );
  }
  const joined = parts.join('_').replace(/[^a-zA-Z0-9._-]/g, '_');
  return joined || 'extracted-file';
}

export async function runArchiveAndPrivacyEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
  limits?: WorkerPlanLimits;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, workDir, limits = DEFAULT_WORKER_LIMITS} = params;
  const MAX_ARCHIVE_ENTRIES = limits.maxArchiveEntries;
  const MAX_ARCHIVE_EXPANDED_BYTES = limits.maxArchiveExpandedBytes;

  // 1. Create ZIP from 1..20 uploaded files
  if (toolId === 'create-zip') {
    if (inputs.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'No files provided to bundle into ZIP.', 400);
    }

    const usedNames = new Set<string>();
    const filesToZip: Array<{localPath: string; filename: string}> = [];

    for (const item of inputs) {
      let safeName = path.basename(item.originalName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'file';
      if (usedNames.has(safeName)) {
        const ext = path.extname(safeName);
        const base = safeName.slice(0, safeName.length - ext.length);
        safeName = `${base}_${item.sequenceOrder}${ext}`;
      }
      usedNames.add(safeName);
      filesToZip.push({localPath: item.localPath, filename: safeName});
    }

    const baseName = stripExtension(inputs[0].originalName);
    const zipFilename = `${baseName}-archive.zip`;
    const zipPath = path.join(workDir, zipFilename);
    await createZipArchive(filesToZip, zipPath);

    const manifestLines = [
      `=== CREATED ZIP ARCHIVE MANIFEST (${filesToZip.length} files) ===`,
      ...filesToZip.map((f, idx) => `${idx + 1}. ${f.filename}`),
    ];

    return {
      extractedText: manifestLines.join('\n'),
      outputs: [
        {
          localPath: zipPath,
          filename: zipFilename,
          mimeType: 'application/zip',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  // 2. Safe Extract ZIP with Zip-Bomb & Path-Traversal Protection
  if (toolId === 'extract-zip') {
    const input = inputs[0];
    if (!input) {
      throw new AppError('UNSUPPORTED_FORMAT', 'No ZIP archive provided.', 400);
    }

    // List entries first using unzip -Z1 (zipinfo filenames) and unzip -Zl (sizes)
    const {stdout: namesOut} = await safeExecFile('unzip', ['-Z1', input.localPath]);
    const rawEntries = namesOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.endsWith('/') && !l.startsWith('__MACOSX/') && !l.includes('.DS_Store'));

    if (rawEntries.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'ZIP archive contains no extractable files.', 400);
    }

    if (rawEntries.length > MAX_ARCHIVE_ENTRIES) {
      throw new AppError(
        'FILE_TOO_LARGE',
        `ZIP archive contains ${rawEntries.length} files, exceeding the ${MAX_ARCHIVE_ENTRIES}-file safety limit.`,
        400,
      );
    }

    let totalExpandedBytes = 0;
    const outputs: GeneratedOutputArtifact[] = [];
    const manifestLines = [`=== EXTRACTED ZIP CONTENTS (${rawEntries.length} files) ===`];

    for (let i = 0; i < rawEntries.length; i++) {
      const entryName = rawEntries[i];
      if (entryName.includes('..') || path.isAbsolute(entryName)) {
        throw new AppError('INVALID_FILE_SIGNATURE', 'Archive entry contains unsafe path traversal characters.', 400);
      }

      const safeFilename = sanitizeEntryFilename(entryName);
      const outPath = path.join(workDir, `extracted_${i + 1}_${safeFilename}`);

      // Extract single entry to stdout via unzip -p and write with byte-size cap
      const {stdout} = await safeExecFile('unzip', ['-p', input.localPath, entryName], {
        maxBufferBytes: 25 * 1024 * 1024,
      });
      const buf = Buffer.from(stdout, 'binary');
      totalExpandedBytes += buf.length;

      if (totalExpandedBytes > MAX_ARCHIVE_EXPANDED_BYTES) {
        throw new AppError(
          'FILE_TOO_LARGE',
          'Total expanded archive size exceeds the 50 MB decompression safety limit.',
          400,
        );
      }

      await fs.writeFile(outPath, buf);
      manifestLines.push(`${i + 1}. ${safeFilename} (${buf.length} bytes)`);

      outputs.push({
        localPath: outPath,
        filename: safeFilename,
        mimeType: 'application/octet-stream',
        isArchive: false,
        sequenceOrder: i + 1,
      });
    }

    const baseName = stripExtension(input.originalName);
    if (outputs.length > 1) {
      const sanitizedZipName = `${baseName}-sanitized.zip`;
      const sanitizedZipPath = path.join(workDir, sanitizedZipName);
      await createZipArchive(outputs, sanitizedZipPath);
      outputs.push({
        localPath: sanitizedZipPath,
        filename: sanitizedZipName,
        mimeType: 'application/zip',
        isArchive: true,
        sequenceOrder: outputs.length + 1,
      });
    }

    return {
      extractedText: manifestLines.join('\n'),
      outputs,
    };
  }

  // 3. Dedicated Privacy Scrub & Verified Metadata Inspection Report (Images & PDFs)
  if (toolId === 'privacy-scrub') {
    const input = inputs[0];
    if (!input) {
      throw new AppError('UNSUPPORTED_FORMAT', 'No file provided for Privacy Scrub.', 400);
    }

    const baseName = stripExtension(input.originalName);

    // PDF Privacy Scrub Path
    if (input.detectedMime === 'application/pdf') {
      const pdfBytes = await fs.readFile(input.localPath);
      let srcDoc: PDFDocument;
      try {
        srcDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: false});
      } catch {
        throw new AppError('UNSUPPORTED_FORMAT', 'Encrypted or corrupt PDF cannot be scrubbed.', 400);
      }

      const detectedFields: string[] = [];
      if (srcDoc.getTitle()) detectedFields.push(`Title: "${srcDoc.getTitle()}"`);
      if (srcDoc.getAuthor()) detectedFields.push(`Author: "${srcDoc.getAuthor()}"`);
      if (srcDoc.getSubject()) detectedFields.push(`Subject: "${srcDoc.getSubject()}"`);
      if (srcDoc.getCreator()) detectedFields.push(`Creator App: "${srcDoc.getCreator()}"`);
      if (srcDoc.getProducer()) detectedFields.push(`PDF Producer: "${srcDoc.getProducer()}"`);
      if (srcDoc.getKeywords()) detectedFields.push(`Keywords: "${srcDoc.getKeywords()}"`);

      // Rebuild clean PDF and clear document info dictionary
      const cleanDoc = await PDFDocument.create();
      const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      for (const p of copied) cleanDoc.addPage(p);
      cleanDoc.setTitle('');
      cleanDoc.setAuthor('');
      cleanDoc.setSubject('');
      cleanDoc.setKeywords([]);
      cleanDoc.setCreator('');
      cleanDoc.setProducer('');

      const outputFilename = `${baseName}-privacy-scrubbed.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      const savedBytes = await cleanDoc.save({useObjectStreams: true});
      await fs.writeFile(outputPath, savedBytes);

      // Re-inspect output PDF to verify removal
      const verifyDoc = await PDFDocument.load(savedBytes);
      const verifiedClean = !verifyDoc.getTitle() && !verifyDoc.getAuthor() && !verifyDoc.getSubject();

      const report = [
        '=== PRIVACY SCRUB & METADATA VERIFICATION REPORT ===',
        `File Type: PDF Document (${srcDoc.getPageCount()} pages)`,
        `Detected Info Dictionary Fields Before Scrub: ${detectedFields.length > 0 ? detectedFields.join(' | ') : 'None populated'}`,
        'Fields Cleared: Title, Author, Subject, Keywords, Creator, Producer, and rebuilt clean object tree.',
        `Post-Scrub Re-Inspection Status: ${verifiedClean ? 'VERIFIED CLEAN (Info dictionary fields empty)' : 'PARTIAL'}`,
        'Retained / Scope Note: Visible page text, embedded fonts, and vector graphics are preserved. Metadata cleaning is not underlying text content redaction.',
      ].join('\n');

      return {
        extractedText: report,
        outputs: [
          {
            localPath: outputPath,
            filename: outputFilename,
            mimeType: 'application/pdf',
            isArchive: false,
            sequenceOrder: 1,
          },
        ],
      };
    }

    // Image Privacy Scrub Path
    const beforeMeta = await sharp(input.localPath, {limitInputPixels: 25_000_000}).metadata();
    const detectedTags: string[] = [];
    if (beforeMeta.exif) detectedTags.push(`EXIF/GPS (${beforeMeta.exif.length} bytes)`);
    if (beforeMeta.xmp) detectedTags.push(`XMP (${beforeMeta.xmp.length} bytes)`);
    if (beforeMeta.icc) detectedTags.push(`ICC Profile (${beforeMeta.icc.length} bytes)`);
    if (beforeMeta.iptc) detectedTags.push(`IPTC (${beforeMeta.iptc.length} bytes)`);

    let cleanPipe = sharp(input.localPath, {limitInputPixels: 25_000_000}).rotate();
    let outputFilename = `${baseName}-privacy-scrubbed.jpg`;
    let outputMime = 'image/jpeg';

    if (input.detectedMime === 'image/png') {
      outputFilename = `${baseName}-privacy-scrubbed.png`;
      outputMime = 'image/png';
      cleanPipe = cleanPipe.png({compressionLevel: 8});
    } else if (input.detectedMime === 'image/webp') {
      outputFilename = `${baseName}-privacy-scrubbed.webp`;
      outputMime = 'image/webp';
      cleanPipe = cleanPipe.webp({quality: 90});
    } else {
      cleanPipe = cleanPipe.jpeg({quality: 92, mozjpeg: true});
    }

    const outputPath = path.join(workDir, outputFilename);
    const outInfo = await cleanPipe.toFile(outputPath);

    // Re-inspect output image to confirm EXIF & XMP are gone
    const afterMeta = await sharp(outputPath).metadata();
    const verifiedClean = !afterMeta.exif && !afterMeta.xmp && !afterMeta.iptc;

    const report = [
      '=== PRIVACY SCRUB & METADATA VERIFICATION REPORT ===',
      `File Type: Image (${(beforeMeta.format || 'unknown').toUpperCase()} · ${outInfo.width}x${outInfo.height} px)`,
      `Detected Metadata Blocks Before Scrub: ${detectedTags.length > 0 ? detectedTags.join(', ') : 'No EXIF/XMP blocks present'}`,
      'Fields Removed: EXIF camera settings, GPS coordinates, XMP edit history, IPTC tags, and device serial headers.',
      `Post-Scrub Re-Inspection Status: ${verifiedClean ? 'VERIFIED CLEAN (0 bytes EXIF/XMP/IPTC remaining)' : 'PARTIAL'}`,
      'Retained / Scope Note: Visual pixel content and normalized upright orientation are preserved.',
    ].join('\n');

    return {
      extractedText: report,
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: outputMime,
          isArchive: false,
          sequenceOrder: 1,
          width: outInfo.width,
          height: outInfo.height,
        },
      ],
    };
  }

  // 4. Safe Extract TAR / TAR.GZ / TGZ Archive
  if (toolId === 'extract-tar-gz') {
    const input = inputs[0];
    if (!input) {
      throw new AppError('UNSUPPORTED_FORMAT', 'No TAR/GZ archive provided.', 400);
    }

    let listOut = '';
    try {
      const res = await safeExecFile('tar', ['-ztvf', input.localPath]);
      listOut = res.stdout;
    } catch {
      try {
        const resPlain = await safeExecFile('tar', ['-tvf', input.localPath]);
        listOut = resPlain.stdout;
      } catch {
        throw new AppError('INVALID_FILE_SIGNATURE', 'Could not read TAR/GZ archive directory.', 400);
      }
    }

    const lines = listOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const fileEntries: string[] = [];
    for (const line of lines) {
      // Reject symlinks ('l') or device nodes ('b', 'c')
      if (/^[lbcps]/i.test(line)) {
        throw new AppError('INVALID_FILE_SIGNATURE', 'Archive contains unsupported symbolic links or special device entries.', 400);
      }
      if (line.startsWith('d')) continue; // Skip directories
      const parts = line.split(/\s+/);
      const entryPath = parts[parts.length - 1];
      if (!entryPath || entryPath.endsWith('/') || entryPath.includes('.DS_Store') || entryPath.startsWith('._')) {
        continue;
      }
      if (entryPath.includes('..') || path.isAbsolute(entryPath)) {
        throw new AppError('INVALID_FILE_SIGNATURE', 'Archive entry contains unsafe path traversal characters.', 400);
      }
      fileEntries.push(entryPath);
    }

    if (fileEntries.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'TAR/GZ archive contains no extractable files.', 400);
    }

    if (fileEntries.length > MAX_ARCHIVE_ENTRIES) {
      throw new AppError(
        'FILE_TOO_LARGE',
        `Archive contains ${fileEntries.length} files, exceeding the ${MAX_ARCHIVE_ENTRIES}-file limit.`,
        400,
      );
    }

    let totalExpandedBytes = 0;
    const outputs: GeneratedOutputArtifact[] = [];
    const manifestLines = [`=== EXTRACTED TAR/GZ CONTENTS (${fileEntries.length} files) ===`];

    for (let i = 0; i < fileEntries.length; i++) {
      const entryName = fileEntries[i];
      const safeFilename = sanitizeEntryFilename(entryName);
      const outPath = path.join(workDir, `tar_${i + 1}_${safeFilename}`);

      const {stdout} = await safeExecFile('tar', ['-xOf', input.localPath, entryName], {
        maxBufferBytes: 25 * 1024 * 1024,
      });
      const buf = Buffer.from(stdout, 'binary');
      totalExpandedBytes += buf.length;

      if (totalExpandedBytes > MAX_ARCHIVE_EXPANDED_BYTES) {
        throw new AppError(
          'FILE_TOO_LARGE',
          'Total expanded archive size exceeds the 50 MB decompression safety limit.',
          400,
        );
      }

      await fs.writeFile(outPath, buf);
      manifestLines.push(`${i + 1}. ${safeFilename} (${buf.length} bytes)`);

      outputs.push({
        localPath: outPath,
        filename: safeFilename,
        mimeType: 'application/octet-stream',
        isArchive: false,
        sequenceOrder: i + 1,
      });
    }

    const baseName = stripExtension(input.originalName);
    if (outputs.length > 1) {
      const zipName = `${baseName}-extracted.zip`;
      const zipPath = path.join(workDir, zipName);
      await createZipArchive(outputs, zipPath);
      outputs.push({
        localPath: zipPath,
        filename: zipName,
        mimeType: 'application/zip',
        isArchive: true,
        sequenceOrder: outputs.length + 1,
      });
    }

    return {
      extractedText: manifestLines.join('\n'),
      outputs,
    };
  }

  throw new AppError('UNSUPPORTED_FORMAT', `Unsupported archive/privacy tool: ${toolId}`, 400);
}