import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import {degrees, PDFDocument, rgb, StandardFonts} from 'pdf-lib';
import sharp from 'sharp';
import {AppError} from '../api/errors.js';
import {
  clampNumber,
  DEFAULT_WORKER_LIMITS,
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type GeneratedOutputArtifact,
  type WorkerInputFile,
  type WorkerPlanLimits,
} from './types.js';

function parseOrderedPageList(input: string, totalPages: number, maxPages = 50): number[] {
  const segments = input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) {
    throw new AppError('UNSUPPORTED_FORMAT', 'Provide a valid page list such as "2, 1, 3-5".', 400);
  }
  const pages: number[] = [];
  for (const seg of segments) {
    if (/^\d+$/.test(seg)) {
      const p = Number(seg);
      if (p < 1 || p > totalPages) {
        throw new AppError('UNSUPPORTED_FORMAT', `Page ${p} is out of bounds (1–${totalPages}).`, 400);
      }
      pages.push(p);
    } else if (/^\d+\s*-\s*\d+$/.test(seg)) {
      const [s, e] = seg.split('-').map((x) => Number(x.trim()));
      if (s < 1 || e < 1 || s > e || e > totalPages) {
        throw new AppError('UNSUPPORTED_FORMAT', `Range "${seg}" is invalid for a ${totalPages}-page PDF.`, 400);
      }
      for (let p = s; p <= e; p++) {
        pages.push(p);
      }
    } else {
      throw new AppError('UNSUPPORTED_FORMAT', `Invalid page entry "${seg}".`, 400);
    }
  }
  if (pages.length > maxPages) {
    throw new AppError('UNSUPPORTED_FORMAT', `Page selection exceeds the ${maxPages}-page limit.`, 400);
  }
  return pages;
}

export async function createZipArchive(
  files: Array<{localPath: string; filename: string}>,
  zipOutputPath: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(zipOutputPath);
    const archive = archiver('zip', {zlib: {level: 6}});

    output.on('close', () => resolve());
    archive.on('error', (err) => reject(err));

    archive.pipe(output);
    for (const file of files) {
      archive.file(file.localPath, {name: file.filename});
    }
    archive.finalize();
  });
}

export function parseRequestedPages(
  rangeMode: string,
  rangeInput: string,
  totalPages: number,
  maxAllowedPages: number,
): number[][] {
  if (totalPages > maxAllowedPages && rangeMode !== 'CUSTOM') {
    throw new AppError(
      'UNSUPPORTED_FORMAT',
      `PDF has ${totalPages} pages, which exceeds the ${maxAllowedPages}-page limit for this tool.`,
      400,
    );
  }

  if (rangeMode === 'INDIVIDUAL') {
    return Array.from({length: totalPages}, (_, i) => [i + 1]);
  }

  if (rangeMode === 'ALL' || !rangeInput.trim()) {
    const cap = Math.min(totalPages, maxAllowedPages);
    return [Array.from({length: cap}, (_, i) => i + 1)];
  }

  const segments = rangeInput
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new AppError('UNSUPPORTED_FORMAT', 'Provide a valid page range such as "1-3, 5".', 400);
  }

  const groups: number[][] = [];
  let totalSelected = 0;

  for (const seg of segments) {
    if (/^\d+$/.test(seg)) {
      const p = Number(seg);
      if (p < 1 || p > totalPages) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          `Page ${p} is out of bounds (document has ${totalPages} page(s)).`,
          400,
        );
      }
      groups.push([p]);
      totalSelected += 1;
    } else if (/^\d+\s*-\s*\d+$/.test(seg)) {
      const [startStr, endStr] = seg.split('-').map((s) => s.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (start < 1 || end < 1 || start > end || end > totalPages) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          `Page range "${seg}" is invalid for a ${totalPages}-page PDF.`,
          400,
        );
      }
      const rangePages: number[] = [];
      for (let p = start; p <= end; p++) {
        rangePages.push(p);
      }
      groups.push(rangePages);
      totalSelected += rangePages.length;
    } else {
      throw new AppError('UNSUPPORTED_FORMAT', `Invalid page range format: "${seg}".`, 400);
    }
  }

  if (totalSelected > maxAllowedPages) {
    throw new AppError(
      'UNSUPPORTED_FORMAT',
      `Selected ${totalSelected} pages, exceeding the ${maxAllowedPages}-page cap.`,
      400,
    );
  }

  return groups;
}

async function loadUnencryptedPdf(filePath: string): Promise<PDFDocument> {
  const bytes = await fs.readFile(filePath);
  try {
    return await PDFDocument.load(bytes, {ignoreEncryption: false});
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'Password-protected or encrypted PDFs are not supported. Please unlock the PDF first.',
        400,
      );
    }
    throw new AppError('INVALID_FILE_SIGNATURE', 'Corrupt or unreadable PDF document.', 400);
  }
}

export async function runPdfEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
  limits?: WorkerPlanLimits;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir, limits = DEFAULT_WORKER_LIMITS} = params;
  const maxStructPages = limits.maxPdfPages;
  const maxRasterPages = limits.ocrMaxPages;

  switch (toolId) {
    case 'images-to-pdf': {
      const pdfDoc = await PDFDocument.create();
      const pageSizeSetting = String(settings.pageSize || 'A4').toUpperCase();
      const orientationSetting = String(settings.orientation || 'AUTO').toUpperCase();
      const marginSetting = String(settings.margin || 'SMALL').toUpperCase();
      const marginPt = marginSetting === 'NONE' ? 0 : marginSetting === 'NORMAL' ? 36 : 18;

      for (const item of inputs) {
        // Normalize image orientation & convert to JPEG buffer via Sharp
        const {data: jpegBuffer, info} = await sharp(item.localPath, {
          limitInputPixels: 25_000_000,
          sequentialRead: true,
        })
          .rotate()
          .flatten({background: '#FFFFFF'})
          .jpeg({quality: 90, mozjpeg: true})
          .toBuffer({resolveWithObject: true});

        const embedded = await pdfDoc.embedJpg(jpegBuffer);
        const imgW = info.width || embedded.width;
        const imgH = info.height || embedded.height;

        if (pageSizeSetting === 'FIT') {
          const page = pdfDoc.addPage([imgW + marginPt * 2, imgH + marginPt * 2]);
          page.drawImage(embedded, {
            x: marginPt,
            y: marginPt,
            width: imgW,
            height: imgH,
          });
        } else {
          // A4 = 595.28 x 841.89 pt, US Letter = 612 x 792 pt
          const baseW = pageSizeSetting === 'LETTER' ? 612 : 595.28;
          const baseH = pageSizeSetting === 'LETTER' ? 792 : 841.89;
          const isLandscape =
            orientationSetting === 'LANDSCAPE' ||
            (orientationSetting === 'AUTO' && imgW > imgH);

          const pageW = isLandscape ? baseH : baseW;
          const pageH = isLandscape ? baseW : baseH;
          const availW = Math.max(10, pageW - marginPt * 2);
          const availH = Math.max(10, pageH - marginPt * 2);

          const scale = Math.min(availW / imgW, availH / imgH);
          const drawW = imgW * scale;
          const drawH = imgH * scale;
          const x = (pageW - drawW) / 2;
          const y = (pageH - drawH) / 2;

          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(embedded, {x, y, width: drawW, height: drawH});
        }
      }

      const baseName = stripExtension(inputs[0].originalName);
      const outputFilename =
        inputs.length > 1 ? `${baseName}-and-${inputs.length - 1}-more.pdf` : `${baseName}.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      const pdfBytes = await pdfDoc.save();
      await fs.writeFile(outputPath, pdfBytes);

      return {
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

    case 'merge-pdf': {
      const mergedPdf = await PDFDocument.create();
      let totalPages = 0;

      for (const item of inputs) {
        const srcDoc = await loadUnencryptedPdf(item.localPath);
        const pageCount = srcDoc.getPageCount();
        totalPages += pageCount;
        if (totalPages > maxStructPages) {
          throw new AppError(
            'UNSUPPORTED_FORMAT',
            `Combined PDF page count (${totalPages}) exceeds the 50-page limit for Merge PDF.`,
            400,
          );
        }
        const indices = srcDoc.getPageIndices();
        const copiedPages = await mergedPdf.copyPages(srcDoc, indices);
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
      }

      const outputFilename = `merged-${inputs.length}-documents.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      const pdfBytes = await mergedPdf.save();
      await fs.writeFile(outputPath, pdfBytes);

      return {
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

    case 'split-pdf': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      const mode = String(settings.pageRangeMode || 'CUSTOM').toUpperCase();
      const rangeStr = String(settings.pageRanges || '1');

      const pageGroups = parseRequestedPages(
        mode === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'CUSTOM',
        rangeStr,
        totalPages,
        50,
      );

      const baseName = stripExtension(input.originalName);
      const outputs: GeneratedOutputArtifact[] = [];

      for (let i = 0; i < pageGroups.length; i++) {
        const group = pageGroups[i];
        const partDoc = await PDFDocument.create();
        const zeroBasedIndices = group.map((p) => p - 1);
        const copied = await partDoc.copyPages(srcDoc, zeroBasedIndices);
        for (const page of copied) {
          partDoc.addPage(page);
        }

        const label =
          group.length === 1 ? `page-${group[0]}` : `pages-${group[0]}-${group[group.length - 1]}`;
        const partFilename = `${baseName}-${label}.pdf`;
        const partPath = path.join(workDir, partFilename);
        await fs.writeFile(partPath, await partDoc.save());

        outputs.push({
          localPath: partPath,
          filename: partFilename,
          mimeType: 'application/pdf',
          isArchive: false,
          sequenceOrder: i + 1,
        });
      }

      if (outputs.length > 1) {
        const zipFilename = `${baseName}-split-pages.zip`;
        const zipPath = path.join(workDir, zipFilename);
        await createZipArchive(outputs, zipPath);
        outputs.push({
          localPath: zipPath,
          filename: zipFilename,
          mimeType: 'application/zip',
          isArchive: true,
          sequenceOrder: outputs.length + 1,
        });
      }

      return {outputs};
    }

    case 'pdf-to-jpg': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      const mode = String(settings.pageRangeMode || 'ALL').toUpperCase();
      const rangeStr = String(settings.pageRanges || '');
      const dpi = Number(settings.dpi) === 300 ? 300 : 150;

      const groups = parseRequestedPages(mode, rangeStr, totalPages, maxRasterPages);
      const targetPages = Array.from(new Set(groups.flat())).sort((a, b) => a - b);

      const baseName = stripExtension(input.originalName);
      const outputs: GeneratedOutputArtifact[] = [];

      for (let i = 0; i < targetPages.length; i++) {
        const pageNum = targetPages[i];
        const outPrefix = path.join(workDir, `render_${pageNum}`);

        await safeExecFile('pdftoppm', [
          '-jpeg',
          '-jpegopt',
          'quality=88',
          '-r',
          String(dpi),
          '-f',
          String(pageNum),
          '-l',
          String(pageNum),
          '-singlefile',
          input.localPath,
          outPrefix,
        ]);

        const renderedPath = `${outPrefix}.jpg`;
        const finalFilename = `${baseName}-page-${pageNum}.jpg`;
        const finalPath = path.join(workDir, finalFilename);
        await fs.rename(renderedPath, finalPath);

        const meta = await sharp(finalPath).metadata();
        outputs.push({
          localPath: finalPath,
          filename: finalFilename,
          mimeType: 'image/jpeg',
          isArchive: false,
          sequenceOrder: i + 1,
          width: meta.width,
          height: meta.height,
        });
      }

      if (outputs.length > 1) {
        const zipFilename = `${baseName}-pages-jpg.zip`;
        const zipPath = path.join(workDir, zipFilename);
        await createZipArchive(outputs, zipPath);
        outputs.push({
          localPath: zipPath,
          filename: zipFilename,
          mimeType: 'application/zip',
          isArchive: true,
          sequenceOrder: outputs.length + 1,
        });
      }

      return {outputs};
    }

    case 'pdf-to-png': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      const mode = String(settings.pageRangeMode || 'ALL').toUpperCase();
      const rangeStr = String(settings.pageRanges || '');
      const dpi = Number(settings.dpi) === 300 ? 300 : 150;

      const groups = parseRequestedPages(mode, rangeStr, totalPages, maxRasterPages);
      const targetPages = Array.from(new Set(groups.flat())).sort((a, b) => a - b);

      const baseName = stripExtension(input.originalName);
      const outputs: GeneratedOutputArtifact[] = [];

      for (let i = 0; i < targetPages.length; i++) {
        const pageNum = targetPages[i];
        const outPrefix = path.join(workDir, `render_png_${pageNum}`);

        await safeExecFile('pdftoppm', [
          '-png',
          '-r',
          String(dpi),
          '-f',
          String(pageNum),
          '-l',
          String(pageNum),
          '-singlefile',
          input.localPath,
          outPrefix,
        ]);

        const renderedPath = `${outPrefix}.png`;
        const finalFilename = `${baseName}-page-${pageNum}.png`;
        const finalPath = path.join(workDir, finalFilename);
        await fs.rename(renderedPath, finalPath);

        const meta = await sharp(finalPath).metadata();
        outputs.push({
          localPath: finalPath,
          filename: finalFilename,
          mimeType: 'image/png',
          isArchive: false,
          sequenceOrder: i + 1,
          width: meta.width,
          height: meta.height,
        });
      }

      if (outputs.length > 1) {
        const zipFilename = `${baseName}-pages-png.zip`;
        const zipPath = path.join(workDir, zipFilename);
        await createZipArchive(outputs, zipPath);
        outputs.push({
          localPath: zipPath,
          filename: zipFilename,
          mimeType: 'application/zip',
          isArchive: true,
          sequenceOrder: outputs.length + 1,
        });
      }

      return {outputs};
    }

    case 'compress-pdf': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Compress PDF supports up to 50 pages per document.', 400);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-compressed.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      const level = String(settings.compressionLevel || 'balanced').toLowerCase();

      if (level === 'strong') {
        if (totalPages > maxRasterPages) {
          throw new AppError(
            'UNSUPPORTED_FORMAT',
            'Strong raster PDF compression is capped at 10 pages. Choose Balanced mode for up to 50 pages.',
            400,
          );
        }
        const compactDoc = await PDFDocument.create();
        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
          const prefix = path.join(workDir, `cmp_${pageNum}`);
          await safeExecFile('pdftoppm', [
            '-jpeg',
            '-jpegopt',
            'quality=72',
            '-r',
            '130',
            '-f',
            String(pageNum),
            '-l',
            String(pageNum),
            '-singlefile',
            input.localPath,
            prefix,
          ]);
          const jpgBuf = await sharp(`${prefix}.jpg`).jpeg({quality: 70, mozjpeg: true}).toBuffer();
          const emb = await compactDoc.embedJpg(jpgBuf);
          const srcPage = srcDoc.getPage(pageNum - 1);
          const {width, height} = srcPage.getSize();
          const newPage = compactDoc.addPage([width, height]);
          newPage.drawImage(emb, {x: 0, y: 0, width, height});
        }
        await fs.writeFile(outputPath, await compactDoc.save({useObjectStreams: true}));
      } else {
        // Balanced structural compression: strip metadata, rebuild clean page tree with object streams, and run qpdf if installed
        const cleanDoc = await PDFDocument.create();
        const copied = await cleanDoc.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const p of copied) cleanDoc.addPage(p);
        const stagePath = path.join(workDir, 'stage-clean.pdf');
        await fs.writeFile(stagePath, await cleanDoc.save({useObjectStreams: true}));

        try {
          await safeExecFile('qpdf', [
            '--stream-data=compress',
            '--object-streams=generate',
            '--recompress-flate',
            '--compression-level=9',
            stagePath,
            outputPath,
          ]);
        } catch {
          await fs.copyFile(stagePath, outputPath);
        }
      }

      return {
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

    case 'rotate-pdf': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = pdfDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Rotate PDF supports up to 50 pages.', 400);
      }

      const rawAngle = Number(settings.rotationAngle);
      const addAngle = rawAngle === 180 || rawAngle === 270 ? rawAngle : 90;
      const mode = String(settings.pageRangeMode || 'ALL').toUpperCase();
      const rangeStr = String(settings.pageRanges || '');

      const targetSet =
        mode === 'CUSTOM'
          ? new Set(parseOrderedPageList(rangeStr, totalPages, maxStructPages))
          : new Set(Array.from({length: totalPages}, (_, i) => i + 1));

      for (let i = 0; i < totalPages; i++) {
        if (targetSet.has(i + 1)) {
          const page = pdfDoc.getPage(i);
          const current = page.getRotation().angle || 0;
          page.setRotation(degrees((current + addAngle) % 360));
        }
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-rotated.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'organize-pdf': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Organize PDF supports up to 50 pages.', 400);
      }

      const orderStr = String(settings.pageOrder || '1');
      const orderedPages = parseOrderedPageList(orderStr, totalPages, maxStructPages);

      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(
        srcDoc,
        orderedPages.map((p) => p - 1),
      );
      for (const page of copied) {
        outDoc.addPage(page);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-reordered.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await outDoc.save());

      return {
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

    case 'delete-pdf-pages': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Delete PDF Pages supports up to 50 pages.', 400);
      }

      const delStr = String(settings.deletePages || '');
      const toDelete = new Set(parseOrderedPageList(delStr, totalPages, maxStructPages));
      const keepZeroBased: number[] = [];

      for (let p = 1; p <= totalPages; p++) {
        if (!toDelete.has(p)) {
          keepZeroBased.push(p - 1);
        }
      }

      if (keepZeroBased.length === 0) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          `Cannot delete all ${totalPages} page(s). At least 1 page must remain in the PDF.`,
          400,
        );
      }

      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(srcDoc, keepZeroBased);
      for (const page of copied) {
        outDoc.addPage(page);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-trimmed.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await outDoc.save({useObjectStreams: true}));

      return {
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

    case 'watermark-pdf': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = pdfDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Watermark PDF supports up to 50 pages.', 400);
      }

      const rawText = String(settings.watermarkText || 'CONFIDENTIAL')
        .replace(/[^\x20-\x7E]/g, '')
        .trim()
        .slice(0, 60) || 'CONFIDENTIAL';
      const opacity = clampNumber(settings.watermarkOpacity, 10, 80, 30) / 100;
      const position = String(settings.watermarkPosition || 'center');
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      for (const page of pdfDoc.getPages()) {
        const {width, height} = page.getSize();
        if (position === 'bottom-right') {
          const size = 14;
          const textW = font.widthOfTextAtSize(rawText, size);
          page.drawText(rawText, {
            x: Math.max(18, width - textW - 24),
            y: 22,
            size,
            font,
            color: rgb(0.25, 0.28, 0.35),
            opacity,
          });
        } else if (position === 'top-right') {
          const size = 14;
          const textW = font.widthOfTextAtSize(rawText, size);
          page.drawText(rawText, {
            x: Math.max(18, width - textW - 24),
            y: Math.max(24, height - 32),
            size,
            font,
            color: rgb(0.25, 0.28, 0.35),
            opacity,
          });
        } else {
          const size = Math.max(24, Math.min(64, Math.round(Math.min(width, height) * 0.08)));
          const textW = font.widthOfTextAtSize(rawText, size);
          page.drawText(rawText, {
            x: Math.max(24, (width - textW * 0.75) / 2),
            y: Math.max(24, height / 2 - size / 2),
            size,
            font,
            color: rgb(0.3, 0.33, 0.4),
            opacity,
            rotate: degrees(35),
          });
        }
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-watermarked.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'page-numbers-pdf': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const pages = pdfDoc.getPages();
      const totalPages = pages.length;
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Page Numbers PDF supports up to 50 pages.', 400);
      }

      const pos = String(settings.pageNumberPosition || 'bottom-center');
      const startNum = clampNumber(settings.startPageNumber, 1, 9999, 1);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontSize = 10;

      pages.forEach((page, idx) => {
        const {width, height} = page.getSize();
        const label = `Page ${startNum + idx} of ${startNum + totalPages - 1}`;
        const textW = font.widthOfTextAtSize(label, fontSize);

        let x = (width - textW) / 2;
        let y = 20;
        if (pos === 'bottom-right') {
          x = Math.max(20, width - textW - 24);
          y = 20;
        } else if (pos === 'top-right') {
          x = Math.max(20, width - textW - 24);
          y = Math.max(20, height - 26);
        }

        page.drawText(label, {
          x,
          y,
          size: fontSize,
          font,
          color: rgb(0.2, 0.23, 0.3),
        });
      });

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-numbered.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'extract-pdf-images': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      if (totalPages > 20) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Extract PDF Images supports PDFs up to 20 pages.', 400);
      }

      const baseName = stripExtension(input.originalName);
      const extractPrefix = path.join(workDir, 'extimg');

      try {
        await safeExecFile('pdfimages', ['-png', '-l', '20', input.localPath, extractPrefix]);
      } catch {
        // Fallback handled below if pdfimages produces no files
      }

      const allDirFiles = await fs.readdir(workDir);
      let extractedFiles = allDirFiles
        .filter((f) => f.startsWith('extimg') && f.endsWith('.png'))
        .sort()
        .slice(0, 30);

      // If the PDF contains only vector graphics with no raw embedded bitmaps, render up to 5 pages as PNGs
      if (extractedFiles.length === 0) {
        const cap = Math.min(totalPages, 5);
        for (let p = 1; p <= cap; p++) {
          const pref = path.join(workDir, `extimg_page_${p}`);
          await safeExecFile('pdftoppm', [
            '-png',
            '-r',
            '150',
            '-f',
            String(p),
            '-l',
            String(p),
            '-singlefile',
            input.localPath,
            pref,
          ]);
        }
        const afterRender = await fs.readdir(workDir);
        extractedFiles = afterRender.filter((f) => f.startsWith('extimg') && f.endsWith('.png')).sort();
      }

      const outputs: GeneratedOutputArtifact[] = [];
      for (let i = 0; i < extractedFiles.length; i++) {
        const rawName = extractedFiles[i];
        const finalName = `${baseName}-image-${i + 1}.png`;
        const rawPath = path.join(workDir, rawName);
        const finalPath = path.join(workDir, finalName);
        await fs.rename(rawPath, finalPath);
        const meta = await sharp(finalPath).metadata();
        outputs.push({
          localPath: finalPath,
          filename: finalName,
          mimeType: 'image/png',
          isArchive: false,
          sequenceOrder: i + 1,
          width: meta.width,
          height: meta.height,
        });
      }

      if (outputs.length > 1) {
        const zipFilename = `${baseName}-extracted-images.zip`;
        const zipPath = path.join(workDir, zipFilename);
        await createZipArchive(outputs, zipPath);
        outputs.push({
          localPath: zipPath,
          filename: zipFilename,
          mimeType: 'application/zip',
          isArchive: true,
          sequenceOrder: outputs.length + 1,
        });
      }

      return {outputs};
    }

    case 'protect-pdf': {
      const input = inputs[0];
      await loadUnencryptedPdf(input.localPath); // Verify valid unencrypted PDF first
      const password = String(settings.pdfPassword || '').trim();
      if (password.length < 4 || password.length > 64) {
        throw new AppError('UNSUPPORTED_FORMAT', 'PDF password must be between 4 and 64 characters.', 400);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-protected.pdf`;
      const outputPath = path.join(workDir, outputFilename);

      await safeExecFile('qpdf', [
        '--encrypt',
        password,
        password,
        '256',
        '--',
        input.localPath,
        outputPath,
      ]);

      return {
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

    case 'unlock-pdf': {
      const input = inputs[0];
      const password = String(settings.pdfPassword || '').trim();
      if (!password) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Provide the authorized password to unlock this PDF.', 400);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-unlocked.pdf`;
      const outputPath = path.join(workDir, outputFilename);

      try {
        await safeExecFile('qpdf', [`--password=${password}`, '--decrypt', input.localPath, outputPath]);
      } catch {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          'Could not unlock PDF. Verify that you entered the correct authorized password.',
          400,
        );
      }

      return {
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

    case 'tiff-to-pdf': {
      const input = inputs[0];
      const meta = await sharp(input.localPath, {limitInputPixels: 25_000_000}).metadata();
      const totalPages = Math.min(maxRasterPages, Math.max(1, meta.pages || 1));
      const mode = String(settings.tiffPageMode || 'ALL').toUpperCase();
      const pagesToEmbed = mode === 'FIRST' ? 1 : totalPages;

      const pdfDoc = await PDFDocument.create();
      for (let pageIdx = 0; pageIdx < pagesToEmbed; pageIdx++) {
        const {data: jpgBuffer, info} = await sharp(input.localPath, {
          page: pageIdx,
          limitInputPixels: 25_000_000,
        })
          .rotate()
          .flatten({background: '#FFFFFF'})
          .jpeg({quality: 90, mozjpeg: true})
          .toBuffer({resolveWithObject: true});

        const embedded = await pdfDoc.embedJpg(jpgBuffer);
        const page = pdfDoc.addPage([info.width || embedded.width, info.height || embedded.height]);
        page.drawImage(embedded, {
          x: 0,
          y: 0,
          width: info.width || embedded.width,
          height: info.height || embedded.height,
        });
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'add-signature-pdf': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const pages = pdfDoc.getPages();
      const totalPages = pages.length;
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Add Signature supports PDFs up to 50 pages.', 400);
      }

      const targetPageNum = clampNumber(settings.signaturePage, 1, totalPages, totalPages);
      const page = pages[targetPageNum - 1];
      const {width, height} = page.getSize();
      const pos = String(settings.signaturePosition || 'bottom-right');
      const sigDataUrl = typeof settings.signatureDataUrl === 'string' ? settings.signatureDataUrl.trim() : '';
      const sigText =
        String(settings.signatureText || 'Signed')
          .replace(/[^\x20-\x7E]/g, '')
          .trim()
          .slice(0, 50) || 'Signed';

      if (sigDataUrl.startsWith('data:image/png;base64,')) {
        const b64 = sigDataUrl.replace(/^data:image\/png;base64,/, '');
        const pngBuf = Buffer.from(b64, 'base64');
        const embeddedSig = await pdfDoc.embedPng(pngBuf);
        const boxW = Math.min(180, Math.round(width * 0.28));
        const scale = boxW / Math.max(1, embeddedSig.width);
        const boxH = Math.min(80, Math.round(embeddedSig.height * scale));
        const x =
          pos === 'bottom-left'
            ? 36
            : pos === 'bottom-center'
              ? (width - boxW) / 2
              : Math.max(36, width - boxW - 36);
        page.drawImage(embeddedSig, {x, y: 36, width: boxW, height: boxH});
      } else {
        const font = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
        const fontSize = 20;
        const textW = font.widthOfTextAtSize(sigText, fontSize);
        const x =
          pos === 'bottom-left'
            ? 36
            : pos === 'bottom-center'
              ? (width - textW) / 2
              : Math.max(36, width - textW - 36);
        page.drawText(sigText, {
          x,
          y: Math.min(height - 40, 42),
          size: fontSize,
          font,
          color: rgb(0.08, 0.18, 0.48),
        });
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-signed.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'flatten-pdf': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = pdfDoc.getPageCount();
      if (totalPages > maxStructPages) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Flatten PDF supports up to 50 pages.', 400);
      }

      const form = pdfDoc.getForm();
      const fields = form.getFields();
      const fieldNames = fields.map((f) => f.getName());
      if (fields.length > 0) {
        form.flatten();
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-flattened.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save({useObjectStreams: true}));

      const report = [
        '=== PDF FORM FLATTENING REPORT ===',
        `Pages Processed: ${totalPages}`,
        `AcroForm Interactive Fields Detected & Flattened: ${fields.length}`,
        ...(fieldNames.length > 0 ? [`Flattened Field Names: ${fieldNames.slice(0, 30).join(', ')}`] : []),
        'Note: Supported AcroForm fields and widgets were flattened into static page content.',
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

    case 'pdf-grayscale': {
      const input = inputs[0];
      const srcDoc = await loadUnencryptedPdf(input.localPath);
      const totalPages = srcDoc.getPageCount();
      if (totalPages > maxRasterPages) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          'Grayscale PDF is capped at 10 pages per job to ensure crisp 150 DPI rendering.',
          400,
        );
      }

      const grayDoc = await PDFDocument.create();
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const prefix = path.join(workDir, `gray_${pageNum}`);
        await safeExecFile('pdftoppm', [
          '-jpeg',
          '-r',
          '150',
          '-f',
          String(pageNum),
          '-l',
          String(pageNum),
          '-singlefile',
          input.localPath,
          prefix,
        ]);
        const grayJpg = await sharp(`${prefix}.jpg`).grayscale().jpeg({quality: 85, mozjpeg: true}).toBuffer();
        const embedded = await grayDoc.embedJpg(grayJpg);
        const {width, height} = srcDoc.getPage(pageNum - 1).getSize();
        const newPage = grayDoc.addPage([width, height]);
        newPage.drawImage(embedded, {x: 0, y: 0, width, height});
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-grayscale.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await grayDoc.save({useObjectStreams: true}));

      return {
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

    case 'crop-pdf-margins': {
      const input = inputs[0];
      const pdfDoc = await loadUnencryptedPdf(input.localPath);
      const pages = pdfDoc.getPages();
      if (pages.length > 50) {
        throw new AppError('UNSUPPORTED_FORMAT', 'Crop PDF Margins supports up to 50 pages.', 400);
      }

      const topPt = clampNumber(settings.cropMarginTop, 0, 200, 24);
      const bottomPt = clampNumber(settings.cropMarginBottom, 0, 200, 24);
      const leftPt = clampNumber(settings.cropMarginLeft, 0, 200, 24);
      const rightPt = clampNumber(settings.cropMarginRight, 0, 200, 24);

      for (const page of pages) {
        const {width, height} = page.getSize();
        const newW = Math.max(72, width - leftPt - rightPt);
        const newH = Math.max(72, height - topPt - bottomPt);
        page.setCropBox(leftPt, bottomPt, newW, newH);
        page.setMediaBox(leftPt, bottomPt, newW, newH);
      }

      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-cropped.pdf`;
      const outputPath = path.join(workDir, outputFilename);
      await fs.writeFile(outputPath, await pdfDoc.save());

      return {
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

    case 'pdf-repair': {
      const input = inputs[0];
      const baseName = stripExtension(input.originalName);
      const outputFilename = `${baseName}-repaired.pdf`;
      const outputPath = path.join(workDir, outputFilename);

      let recoveryNote = 'Rebuilt PDF cross-reference table and object streams.';
      try {
        await safeExecFile('qpdf', ['--Object-streams=generate', input.localPath, outputPath]);
      } catch {
        // Fallback structural load & rewrite via pdf-lib if qpdf exits non-zero on warnings
        try {
          const rawBytes = await fs.readFile(input.localPath);
          const doc = await PDFDocument.load(rawBytes, {ignoreEncryption: false});
          await fs.writeFile(outputPath, await doc.save({useObjectStreams: true}));
          recoveryNote = 'Reconstructed PDF document tree via structural parser.';
        } catch {
          throw new AppError(
            'PROCESSING_FAILED',
            'This PDF is too severely damaged or encrypted for automatic cross-reference recovery.',
            400,
          );
        }
      }

      return {
        extractedText: `=== PDF REPAIR & STRUCTURAL RECOVERY REPORT ===\nStatus: Completed (Best-Effort Recovery)\nDetails: ${recoveryNote}\nNote: Recovery heuristics repair damaged cross-reference tables where possible; always inspect the output document.`,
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

    default:
      throw new AppError('UNSUPPORTED_FORMAT', `Unsupported PDF tool: ${toolId}`, 400);
  }
}