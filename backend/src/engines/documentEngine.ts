import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import archiver from 'archiver';
import {PDFDocument, rgb, StandardFonts} from 'pdf-lib';
import {AppError} from '../api/errors.js';
import {
  DEFAULT_WORKER_LIMITS,
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type WorkerInputFile,
  type WorkerPlanLimits,
} from './types.js';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""), and multiline cells.
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell);
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell);
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell);
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows;
}

function columnNumberToName(colIndex1Based: number): string {
  let num = colIndex1Based;
  let name = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    num = Math.floor((num - 1) / 26);
  }
  return name;
}

/**
 * Generates a valid OpenXML .XLSX workbook from parsed CSV rows using archiver ZIP packaging.
 */
export async function buildXlsxFromRows(rows: string[][], outputPath: string): Promise<void> {
  const sheetRowsXml = rows
    .slice(0, 20000)
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .slice(0, 256)
        .map((val, cIdx) => {
          const ref = `${columnNumberToName(cIdx + 1)}${rowNum}`;
          const trimmed = val.trim();
          if (trimmed !== '' && /^-?\d+(\.\d+)?$/.test(trimmed) && trimmed.length < 15) {
            return `<c r="${ref}"><v>${trimmed}</v></c>`;
          }
          const safeStr = escapeXml(
            val.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ''),
          );
          return `<c r="${ref}" t="inlineStr"><is><t>${safeStr}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sheet1" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  return new Promise((resolve, reject) => {
    const out = createWriteStream(outputPath);
    const archive = archiver('zip', {zlib: {level: 6}});
    out.on('close', () => resolve());
    archive.on('error', (err) => reject(err));
    archive.pipe(out);

    archive.append(contentTypesXml, {name: '[Content_Types].xml'});
    archive.append(relsXml, {name: '_rels/.rels'});
    archive.append(workbookXml, {name: 'xl/workbook.xml'});
    archive.append(workbookRelsXml, {name: 'xl/_rels/workbook.xml.rels'});
    archive.append(sheetXml, {name: 'xl/worksheets/sheet1.xml'});
    archive.finalize();
  });
}

export async function renderTextLinesToPdf(
  lines: string[],
  outputPath: string,
  pageSize: 'A4' | 'LETTER' = 'A4',
): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pageW = pageSize === 'LETTER' ? 612 : 595.28;
  const pageH = pageSize === 'LETTER' ? 792 : 841.89;
  const margin = 48;
  const fontSize = 10.5;
  const lineHeight = 15;
  const maxTextW = pageW - margin * 2;

  const wrappedLines: string[] = [];
  for (const rawLine of lines) {
    const clean = rawLine.replace(/\t/g, '    ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    if (!clean) {
      wrappedLines.push('');
      continue;
    }
    const words = clean.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxTextW) {
        current = candidate;
      } else {
        if (current) wrappedLines.push(current);
        current = word;
      }
    }
    if (current) wrappedLines.push(current);
  }

  const linesPerPage = Math.max(10, Math.floor((pageH - margin * 2) / lineHeight));
  const totalLines = wrappedLines.length > 0 ? wrappedLines : [''];

  for (let i = 0; i < totalLines.length; i += linesPerPage) {
    const page = pdfDoc.addPage([pageW, pageH]);
    const chunk = totalLines.slice(i, i + linesPerPage);
    chunk.forEach((lineText, idx) => {
      if (lineText) {
        page.drawText(lineText, {
          x: margin,
          y: pageH - margin - (idx + 1) * lineHeight,
          size: fontSize,
          font,
          color: rgb(0.1, 0.12, 0.16),
        });
      }
    });
  }

  await fs.writeFile(outputPath, await pdfDoc.save());
}

async function runLibreOfficeToPdf(inputPath: string, workDir: string): Promise<string> {
  const realWorkDir = await fs.realpath(workDir);
  const loProfileDir = path.join(realWorkDir, 'lo-profile');
  await fs.mkdir(loProfileDir, {recursive: true});
  const profileUrl = pathToFileURL(loProfileDir).href;

  const args = [
    `-env:UserInstallation=${profileUrl}`,
    '--headless',
    '--nologo',
    '--nofirststartwizard',
    '--norestore',
    '--convert-to',
    'pdf',
    '--outdir',
    realWorkDir,
    inputPath,
  ];

  // Try standard Linux/macOS binary locations
  const candidates = [
    'soffice',
    'libreoffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  ];

  let lastErr: unknown = null;
  for (const bin of candidates) {
    try {
      await safeExecFile(bin, args, {timeoutMs: 45_000});
      const files = await fs.readdir(realWorkDir);
      const pdfFile = files.find((f) => f.toLowerCase().endsWith('.pdf'));
      if (pdfFile) {
        return path.join(realWorkDir, pdfFile);
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof AppError
    ? lastErr
    : new AppError(
        'PROCESSING_FAILED',
        'LibreOffice headless is required for Office (DOCX/XLSX/PPTX) conversion. Install LibreOffice or run inside the production worker container.',
        500,
      );
}

export async function runDocumentEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
  limits?: WorkerPlanLimits;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir, limits = DEFAULT_WORKER_LIMITS} = params;
  const input = inputs[0];
  if (!input) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No input document provided.', 400);
  }

  const baseName = stripExtension(input.originalName);

  if (toolId === 'csv-to-xlsx') {
    const csvText = await fs.readFile(input.localPath, 'utf8');
    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'CSV file contains no rows.', 400);
    }

    const outputFilename = `${baseName}.xlsx`;
    const outputPath = path.join(workDir, outputFilename);
    await buildXlsxFromRows(rows, outputPath);

    return {
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'txt-to-pdf') {
    const rawText = await fs.readFile(input.localPath, 'utf8');
    const lines = rawText.split(/\r?\n/);
    const pageSize = String(settings.pageSize || 'A4').toUpperCase() === 'LETTER' ? 'LETTER' : 'A4';
    const outputFilename = `${baseName}.pdf`;
    const outputPath = path.join(workDir, outputFilename);
    await renderTextLinesToPdf(lines, outputPath, pageSize);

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

  if (toolId === 'html-to-pdf') {
    const rawHtml = await fs.readFile(input.localPath, 'utf8');
    // Strip active script tags, external iframes, and remote objects for offline SSRF safety
    const strippedText = rawHtml
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');

    const lines = strippedText
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim());

    const outputFilename = `${baseName}.pdf`;
    const outputPath = path.join(workDir, outputFilename);
    await renderTextLinesToPdf(lines, outputPath, 'A4');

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

  if (toolId === 'docx-to-pdf' || toolId === 'xlsx-to-pdf' || toolId === 'pptx-to-pdf') {
    const inputWithExt = `${input.localPath}${input.detectedExt || path.extname(input.originalName)}`;
    await fs.copyFile(input.localPath, inputWithExt);
    const generatedPdfPath = await runLibreOfficeToPdf(inputWithExt, workDir);

    const outputFilename = `${baseName}.pdf`;
    const finalOutputPath = path.join(workDir, outputFilename);
    if (generatedPdfPath !== finalOutputPath) {
      await fs.rename(generatedPdfPath, finalOutputPath);
    }

    return {
      outputs: [
        {
          localPath: finalOutputPath,
          filename: outputFilename,
          mimeType: 'application/pdf',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'markdown-to-pdf') {
    const rawMd = await fs.readFile(input.localPath, 'utf8');
    // Normalize Markdown formatting into clean printable document lines
    const lines = rawMd
      .split(/\r?\n/)
      .map((line) =>
        line
          .replace(/^#{1,6}\s+/, '')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/\*([^*]+)\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)'),
      );

    const pageSize = String(settings.pageSize || 'A4').toUpperCase() === 'LETTER' ? 'LETTER' : 'A4';
    const outputFilename = `${baseName}.pdf`;
    const outputPath = path.join(workDir, outputFilename);
    await renderTextLinesToPdf(lines, outputPath, pageSize);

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

  if (toolId === 'pdf-table-extractor') {
    const pdfBytes = await fs.readFile(input.localPath);
    let pageCount = 1;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: false});
      const rawPages = pdfDoc.getPageCount();
      if (rawPages > limits.ocrMaxPages) {
        throw new AppError(
          'UNSUPPORTED_FORMAT',
          `PDF has ${rawPages} pages, exceeding the ${limits.ocrMaxPages}-page limit for your ${limits.planId} plan.`,
          400,
        );
      }
      pageCount = Math.max(1, rawPages);
    } catch {
      throw new AppError('UNSUPPORTED_FORMAT', 'Encrypted or unreadable PDF cannot be parsed for tables.', 400);
    }

    let layoutText = '';
    try {
      const res = await safeExecFile('pdftotext', [
        '-layout',
        '-f',
        '1',
        '-l',
        String(pageCount),
        input.localPath,
        '-',
      ]);
      layoutText = res.stdout;
    } catch {
      layoutText = '';
    }

    const rawLines = layoutText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length === 0) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'No extractable text or table rows found in this PDF. For scanned image PDFs, run PDF to Text (OCR) first.',
        400,
      );
    }

    // Split table columns on 2+ consecutive spaces or tabs
    const tableRows: string[][] = rawLines.slice(0, 5000).map((line) =>
      line.split(/\s{2,}|\t+/).map((cell) => cell.trim()),
    );

    const csvEscape = (cell: string) =>
      cell.includes(',') || cell.includes('"') ? `"${cell.replace(/"/g, '""')}"` : cell;
    const csvContent = tableRows.map((r) => r.map(csvEscape).join(',')).join('\n');

    const csvFilename = `${baseName}-tables.csv`;
    const csvPath = path.join(workDir, csvFilename);
    await fs.writeFile(csvPath, csvContent, 'utf8');

    const xlsxFilename = `${baseName}-tables.xlsx`;
    const xlsxPath = path.join(workDir, xlsxFilename);
    await buildXlsxFromRows(tableRows, xlsxPath);

    return {
      extractedText: tableRows
        .slice(0, 40)
        .map((r) => r.map(csvEscape).join(','))
        .join('\n'),
      outputs: [
        {
          localPath: xlsxPath,
          filename: xlsxFilename,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          isArchive: false,
          sequenceOrder: 1,
        },
        {
          localPath: csvPath,
          filename: csvFilename,
          mimeType: 'text/csv',
          isArchive: false,
          sequenceOrder: 2,
        },
      ],
    };
  }

  throw new AppError('UNSUPPORTED_FORMAT', `Unsupported document tool: ${toolId}`, 400);
}