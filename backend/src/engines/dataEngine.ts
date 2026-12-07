import fs from 'node:fs/promises';
import path from 'node:path';
import {AppError} from '../api/errors.js';
import {buildXlsxFromRows, parseCsvRows} from './documentEngine.js';
import {
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type WorkerInputFile,
} from './types.js';

const MAX_ROWS = 20_000;
const MAX_COLS = 256;

export function formatCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str =
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function coerceScalarValue(raw: string): string | number | boolean | null {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if (trimmed.toLowerCase() === 'true') return true;
  if (trimmed.toLowerCase() === 'false') return false;
  if (trimmed.toLowerCase() === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed) && trimmed.length < 15 && !/^0\d+/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function columnLettersToIndex(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Extracts rows from an OpenXML .xlsx file by reading xl/sharedStrings.xml and xl/worksheets/sheet1.xml via unzip.
 */
async function extractXlsxWorksheetRows(xlsxPath: string): Promise<string[][]> {
  const sharedStrings: string[] = [];
  try {
    const {stdout: ssXml} = await safeExecFile('unzip', ['-p', xlsxPath, 'xl/sharedStrings.xml']);
    const siMatches = ssXml.matchAll(/<si[\s>][\s\S]*?<\/si>/g);
    for (const m of siMatches) {
      const tMatches = Array.from(m[0].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g));
      const text = tMatches.map((tm) => decodeXmlEntities(tm[1])).join('');
      sharedStrings.push(text);
    }
  } catch {
    // Workbook uses inline strings or numeric cells only
  }

  let sheetXml = '';
  try {
    const res = await safeExecFile('unzip', ['-p', xlsxPath, 'xl/worksheets/sheet1.xml']);
    sheetXml = res.stdout;
  } catch {
    throw new AppError('INVALID_FILE_SIGNATURE', 'Could not read worksheet from .XLSX archive.', 400);
  }

  const rows: string[][] = [];
  const rowMatches = sheetXml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g);

  for (const rm of rowMatches) {
    if (rows.length >= MAX_ROWS) break;
    const rowXml = rm[1];
    const rowCells: string[] = [];
    const cellMatches = rowXml.matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>/g);

    for (const cm of cellMatches) {
      const attrs = cm[1];
      const inner = cm[2];
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/);
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const colIdx = refMatch ? Math.min(MAX_COLS - 1, columnLettersToIndex(refMatch[1])) : rowCells.length;
      const cellType = typeMatch ? typeMatch[1] : '';

      let cellValue = '';
      if (cellType === 'inlineStr') {
        const tMatch = inner.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/);
        cellValue = tMatch ? decodeXmlEntities(tMatch[1]) : '';
      } else {
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const sIdx = Number(rawV);
          cellValue = sharedStrings[sIdx] ?? rawV;
        } else {
          cellValue = rawV;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push('');
      }
      rowCells[colIdx] = cellValue;
    }

    rows.push(rowCells);
  }

  return rows;
}

function renderSafeMarkdownToHtml(markdown: string, title: string): string {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const formatInline = (text: string) => {
    let out = escapeHtml(text);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" rel="noopener noreferrer">$1</a>',
    );
    return out;
  };

  const lines = markdown.split(/\r?\n/);
  const htmlBlocks: string[] = [];
  let inCodeBlock = false;
  let codeBuffer: string[] = [];
  let inList = false;

  const closeListIfOpen = () => {
    if (inList) {
      htmlBlocks.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeListIfOpen();
      if (inCodeBlock) {
        htmlBlocks.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeListIfOpen();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      closeListIfOpen();
      const level = headingMatch[1].length;
      htmlBlocks.push(`<h${level}>${formatInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    const listMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (listMatch) {
      if (!inList) {
        htmlBlocks.push('<ul>');
        inList = true;
      }
      htmlBlocks.push(`  <li>${formatInline(listMatch[1])}</li>`);
      continue;
    }

    if (trimmed.startsWith('>')) {
      closeListIfOpen();
      htmlBlocks.push(`<blockquote>${formatInline(trimmed.replace(/^>\s*/, ''))}</blockquote>`);
      continue;
    }

    closeListIfOpen();
    htmlBlocks.push(`<p>${formatInline(trimmed)}</p>`);
  }

  closeListIfOpen();
  if (inCodeBlock && codeBuffer.length > 0) {
    htmlBlocks.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 780px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.65; color: #111827; }
    h1, h2, h3 { line-height: 1.25; margin-top: 1.75rem; }
    pre { background: #f3f4f6; padding: 1rem; border-radius: 6px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; background: #f3f4f6; padding: 0.15rem 0.35rem; border-radius: 4px; }
    blockquote { border-left: 3px solid #d1d5db; margin: 1rem 0; padding-left: 1rem; color: #4b5563; }
    a { color: #1d4ed8; }
  </style>
</head>
<body>
${htmlBlocks.join('\n')}
</body>
</html>`;
}

export async function runDataEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir} = params;
  const input = inputs[0];
  if (!input) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No input file provided.', 400);
  }

  const baseName = stripExtension(input.originalName);

  if (toolId === 'json-to-csv' || toolId === 'json-to-xlsx') {
    const rawJson = await fs.readFile(input.localPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new AppError('INVALID_FILE_SIGNATURE', 'Input file is not valid JSON.', 400);
    }

    let records: Array<Record<string, unknown>> = [];
    if (Array.isArray(parsed)) {
      records = parsed.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : {value: item},
      );
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const firstArrayKey = Object.keys(obj).find((k) => Array.isArray(obj[k]));
      if (firstArrayKey && Array.isArray(obj[firstArrayKey])) {
        records = (obj[firstArrayKey] as unknown[]).map((item) =>
          item && typeof item === 'object' && !Array.isArray(item)
            ? (item as Record<string, unknown>)
            : {value: item},
        );
      } else {
        records = [obj];
      }
    } else {
      throw new AppError('UNSUPPORTED_FORMAT', 'JSON must contain an object or array of records.', 400);
    }

    const boundedRecords = records.slice(0, MAX_ROWS);
    const headerSet = new Set<string>();
    for (const rec of boundedRecords) {
      for (const key of Object.keys(rec)) {
        if (headerSet.size < MAX_COLS) headerSet.add(key);
      }
    }

    const headers = Array.from(headerSet);
    if (headers.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'JSON contains no tabular fields to export.', 400);
    }

    const csvLines: string[] = [headers.map(formatCsvCell).join(',')];
    for (const rec of boundedRecords) {
      csvLines.push(headers.map((h) => formatCsvCell(rec[h])).join(','));
    }

    if (toolId === 'json-to-xlsx') {
      const rows: string[][] = [
        headers,
        ...boundedRecords.map((rec) =>
          headers.map((h) => {
            const val = rec[h];
            if (val === null || val === undefined) return '';
            return typeof val === 'object' ? JSON.stringify(val) : String(val);
          }),
        ),
      ];
      const outputFilename = `${baseName}.xlsx`;
      const outputPath = path.join(workDir, outputFilename);
      await buildXlsxFromRows(rows, outputPath);

      return {
        extractedText: csvLines.slice(0, 40).join('\n'),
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

    const csvContent = csvLines.join('\n');
    const outputFilename = `${baseName}.csv`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, csvContent, 'utf8');

    return {
      extractedText: csvLines.slice(0, 50).join('\n'),
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'text/csv',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'csv-to-json') {
    const rawCsv = await fs.readFile(input.localPath, 'utf8');
    const rows = parseCsvRows(rawCsv)
      .filter((r) => r.some((cell) => cell.trim() !== ''))
      .slice(0, MAX_ROWS);

    if (rows.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'CSV file contains no non-empty rows.', 400);
    }

    const hasHeader = settings.csvHasHeader !== false;
    const indent = Number(settings.jsonIndent) === 4 ? 4 : 2;

    let resultObjects: Array<Record<string, unknown>> = [];
    if (hasHeader) {
      const headers = rows[0]
        .slice(0, MAX_COLS)
        .map((h, idx) => h.trim() || `column_${idx + 1}`);
      resultObjects = rows.slice(1).map((row) => {
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h] = coerceScalarValue(row[idx] ?? '');
        });
        return obj;
      });
    } else {
      resultObjects = rows.map((row) => {
        const obj: Record<string, unknown> = {};
        row.slice(0, MAX_COLS).forEach((val, idx) => {
          obj[`col_${idx + 1}`] = coerceScalarValue(val);
        });
        return obj;
      });
    }

    const jsonString = JSON.stringify(resultObjects, null, indent);
    const outputFilename = `${baseName}.json`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, jsonString, 'utf8');

    return {
      extractedText: jsonString.slice(0, 8000),
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'application/json',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'xlsx-to-csv') {
    const rows = await extractXlsxWorksheetRows(input.localPath);
    if (rows.length === 0) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Excel worksheet contains no rows.', 400);
    }
    const csvLines = rows.map((row) => row.map(formatCsvCell).join(','));
    const csvContent = csvLines.join('\n');
    const outputFilename = `${baseName}.csv`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, csvContent, 'utf8');

    return {
      extractedText: csvLines.slice(0, 50).join('\n'),
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'text/csv',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'markdown-to-html') {
    const rawMd = await fs.readFile(input.localPath, 'utf8');
    const htmlContent = renderSafeMarkdownToHtml(rawMd, baseName);
    const outputFilename = `${baseName}.html`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, htmlContent, 'utf8');

    return {
      extractedText: htmlContent.slice(0, 8000),
      outputs: [
        {
          localPath: outputPath,
          filename: outputFilename,
          mimeType: 'text/html',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  throw new AppError('UNSUPPORTED_FORMAT', `Unsupported data tool: ${toolId}`, 400);
}