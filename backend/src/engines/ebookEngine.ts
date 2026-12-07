import fs from 'node:fs/promises';
import path from 'node:path';
import {AppError} from '../api/errors.js';
import {renderTextLinesToPdf} from './documentEngine.js';
import {
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type WorkerInputFile,
} from './types.js';

function htmlToReadableParagraphs(xhtml: string): string {
  return xhtml
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|section|article|tr)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&lsquo;|&rsquo;|&#8216;|&#8217;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractDrmFreeEpubText(epubPath: string): Promise<string> {
  // 1. List all archive entries via unzip -Z1
  let entryListOut = '';
  try {
    const res = await safeExecFile('unzip', ['-Z1', epubPath]);
    entryListOut = res.stdout;
  } catch {
    throw new AppError('INVALID_FILE_SIGNATURE', 'Uploaded file is not a valid EPUB container.', 400);
  }

  const entries = entryListOut
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 2. Check for DRM encryption (META-INF/encryption.xml or rights.xml)
  if (entries.some((e) => e === 'META-INF/encryption.xml' || e === 'META-INF/rights.xml')) {
    try {
      const {stdout: encXml} = await safeExecFile('unzip', ['-p', epubPath, 'META-INF/encryption.xml']);
      if (encXml.includes('EncryptedData') && !encXml.includes('idpf.org/2008/embedding')) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          'This EPUB file is protected by DRM encryption. Only DRM-free EPUB books can be converted.',
          400,
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  // 3. Locate OPF package file via META-INF/container.xml to preserve chapter spine order
  let chapterEntries: string[] = [];
  if (entries.includes('META-INF/container.xml')) {
    try {
      const {stdout: containerXml} = await safeExecFile('unzip', [
        '-p',
        epubPath,
        'META-INF/container.xml',
      ]);
      const opfMatch = containerXml.match(/full-path=["']([^"']+\.opf)["']/i);
      if (opfMatch && entries.includes(opfMatch[1])) {
        const opfPath = opfMatch[1];
        const opfDir = path.posix.dirname(opfPath);
        const {stdout: opfXml} = await safeExecFile('unzip', ['-p', epubPath, opfPath]);

        const manifestMap = new Map<string, string>();
        for (const itemMatch of opfXml.matchAll(/<item\s+([^>]+)>/gi)) {
          const attrs = itemMatch[1];
          const idM = attrs.match(/\bid=["']([^"']+)["']/i);
          const hrefM = attrs.match(/\bhref=["']([^"']+)["']/i);
          const mediaM = attrs.match(/\bmedia-type=["']([^"']+)["']/i);
          if (idM && hrefM && (!mediaM || /html|xml/i.test(mediaM[1]))) {
            const cleanHref = decodeURIComponent(hrefM[1].split('#')[0]);
            const resolved =
              opfDir && opfDir !== '.' ? path.posix.normalize(`${opfDir}/${cleanHref}`) : cleanHref;
            manifestMap.set(idM[1], resolved);
          }
        }

        for (const refMatch of opfXml.matchAll(/<itemref\s+[^>]*\bidref=["']([^"']+)["']/gi)) {
          const targetPath = manifestMap.get(refMatch[1]);
          if (targetPath && entries.includes(targetPath)) {
            chapterEntries.push(targetPath);
          }
        }
      }
    } catch {
      // Fallback to all xhtml/html entries below
    }
  }

  if (chapterEntries.length === 0) {
    chapterEntries = entries
      .filter((e) => /\.(xhtml|html|htm)$/i.test(e) && !e.includes('nav.') && !e.includes('toc.'))
      .sort();
  }

  if (chapterEntries.length === 0) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No readable XHTML/HTML chapter content found in EPUB.', 400);
  }

  const chapterTexts: string[] = [];
  for (const chapterEntry of chapterEntries.slice(0, 120)) {
    try {
      const {stdout: rawHtml} = await safeExecFile('unzip', ['-p', epubPath, chapterEntry], {
        maxBufferBytes: 10 * 1024 * 1024,
      });
      const text = htmlToReadableParagraphs(rawHtml);
      if (text.length > 0) {
        chapterTexts.push(text);
      }
    } catch {
      // Skip unreadable chapter item
    }
  }

  const fullText = chapterTexts.join('\n\n----------------------------------------\n\n').trim();
  if (!fullText) {
    throw new AppError('UNSUPPORTED_FORMAT', 'EPUB contains no extractable text content.', 400);
  }

  return fullText;
}

export async function runEbookEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir} = params;
  const input = inputs[0];
  if (!input) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No EPUB file provided.', 400);
  }

  const baseName = stripExtension(input.originalName);
  const extractedBookText = await extractDrmFreeEpubText(input.localPath);

  if (toolId === 'epub-to-txt') {
    const outputFilename = `${baseName}.txt`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, extractedBookText, 'utf8');

    return {
      extractedText: extractedBookText.slice(0, 10000),
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'text/plain',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'epub-to-pdf') {
    const outputFilename = `${baseName}.pdf`;
    const outputPath = path.join(workDir, outputFilename);
    const pageSize = String(settings.pageSize || 'A4').toUpperCase() === 'LETTER' ? 'LETTER' : 'A4';

    // Try Calibre ebook-convert CLI first if installed on worker; otherwise render via built-in paginator
    let convertedWithCalibre = false;
    try {
      const inputEpubPath = `${input.localPath}.epub`;
      await fs.copyFile(input.localPath, inputEpubPath);
      await safeExecFile(
        'ebook-convert',
        [inputEpubPath, outputPath, '--paper-size', pageSize.toLowerCase()],
        {timeoutMs: 45_000},
      );
      const stat = await fs.stat(outputPath);
      if (stat.size > 0) convertedWithCalibre = true;
    } catch {
      convertedWithCalibre = false;
    }

    if (!convertedWithCalibre) {
      const lines = extractedBookText.split(/\r?\n/);
      await renderTextLinesToPdf(lines, outputPath, pageSize);
    }

    return {
      extractedText: extractedBookText.slice(0, 6000),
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

  throw new AppError('UNSUPPORTED_FORMAT', `Unsupported ebook tool: ${toolId}`, 400);
}