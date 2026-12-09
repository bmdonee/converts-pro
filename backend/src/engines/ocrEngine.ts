import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import {PDFDocument} from 'pdf-lib';
import sharp from 'sharp';
import {AppError} from '../api/errors.js';
import {env} from '../config/env.js';
import {
  DEFAULT_WORKER_LIMITS,
  safeExecFile,
  stripExtension,
  type EngineExecutionResult,
  type WorkerInputFile,
  type WorkerPlanLimits,
} from './types.js';

const ALLOWED_LANGUAGES = new Set(['eng', 'ara', 'eng+ara']);

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function containsArabicScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

/**
 * Generates a valid Microsoft Word OpenXML (.docx) file from extracted OCR text,
 * automatically setting right-to-left (<w:bidi/>) paragraph alignment on Arabic lines.
 */
async function buildDocxFromText(text: string, outputPath: string): Promise<void> {
  const lines = text.split(/\r?\n/);
  const paragraphsXml = lines
    .map((line) => {
      const cleaned = line.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
      const isRtl = containsArabicScript(cleaned);
      const pPr = isRtl ? '<w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr>' : '';
      const rPr = isRtl ? '<w:rPr><w:rtl/></w:rPr>' : '';
      return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(cleaned)}</w:t></w:r></w:p>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return new Promise((resolve, reject) => {
    const out = createWriteStream(outputPath);
    const archive = archiver('zip', {zlib: {level: 6}});
    out.on('close', () => resolve());
    archive.on('error', (err) => reject(err));
    archive.pipe(out);

    archive.append(contentTypesXml, {name: '[Content_Types].xml'});
    archive.append(relsXml, {name: '_rels/.rels'});
    archive.append(documentXml, {name: 'word/document.xml'});
    archive.finalize();
  });
}

let cachedInstalledLangs: Set<string> | null = null;

async function getInstalledTesseractLanguages(): Promise<Set<string>> {
  if (cachedInstalledLangs) return cachedInstalledLangs;
  try {
    const {stdout} = await safeExecFile('tesseract', ['--list-langs'], {timeoutMs: 5_000});
    const langs = stdout
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith('list of available'));
    cachedInstalledLangs = new Set(langs);
    return cachedInstalledLangs;
  } catch {
    return new Set(['eng']);
  }
}

async function resolveVerifiedLanguage(lang: unknown): Promise<string> {
  const code = typeof lang === 'string' ? lang.trim().toLowerCase() : 'eng';
  if (!ALLOWED_LANGUAGES.has(code)) {
    throw new AppError(
      'UNSUPPORTED_FORMAT',
      `OCR language "${code}" is not in the approved language allowlist.`,
      400,
    );
  }

  const installed = await getInstalledTesseractLanguages();
  const requiredParts = code.split('+');
  for (const part of requiredParts) {
    if (!installed.has(part)) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `OCR language pack "${part}" is not installed on this worker host. Install tesseract-ocr-${part} (or brew install tesseract-lang on macOS).`,
        400,
      );
    }
  }

  return code;
}

async function runTesseractOnImage(imagePath: string, lang: string, workDir: string): Promise<string> {
  const outBase = path.join(workDir, `tess_out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  await safeExecFile(
    'tesseract',
    [imagePath, outBase, '-l', lang, '--oem', '1', '--psm', '3'],
    {timeoutMs: 45_000},
  );
  const txtFile = `${outBase}.txt`;
  try {
    const content = await fs.readFile(txtFile, 'utf8');
    return content.trim();
  } catch {
    return '';
  }
}

interface PdfFontSpec {
  id: string;
  sizePt: number;
  family: string;
  colorHex: string;
}

interface PdfTextFragment {
  top: number;
  left: number;
  width: number;
  height: number;
  fontId: string;
  bold: boolean;
  italic: boolean;
  text: string;
}

interface GroupedVisualLine {
  top: number;
  height: number;
  left: number;
  fragments: PdfTextFragment[];
}

function cleanPdfUnicodeText(raw: string): string {
  return raw
    // Replace PDF private-use bullet glyphs (\uF0B7, \uF0A7, \uF0D8, etc.) with standard bullet •
    .replace(/[\uF000-\uF8FF]/g, '•')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .trim();
}

function isBulletOnlyToken(text: string): boolean {
  return /^[•·▪▸‣◦\-–—]+$/.test(text.trim());
}

/**
 * Converts a PDF into a styled OpenXML Word (.docx) document using `pdftohtml -xml` layout coordinates,
 * preserving font sizes, hex colors, bold/italic weights, bullet lists, flowing paragraphs, and bordered tables.
 */
async function convertPdfToStyledDocx(params: {
  pdfPath: string;
  outputPath: string;
  workDir: string;
  pageCount: number;
  lang: string;
  timeoutMs?: number;
}): Promise<string> {
  const {pdfPath, outputPath, workDir, pageCount, lang, timeoutMs = 180_000} = params;

  // Primary High-Fidelity Vector & Table Reconstruction Engine (pdf2docx / PyMuPDF):
  // Reconstructs exact PDF vector tables, cell shading (#172554 navy headers), borders, callout boxes, fonts, and colors
  try {
    const scriptPath = path.resolve(process.cwd(), 'src/engines/pdf_to_docx_runner.py');
    const pythonCandidates = [
      'python3',
      '/opt/homebrew/bin/python3',
      '/usr/local/bin/python3',
      '/usr/bin/python3',
    ];

    for (const pyBin of pythonCandidates) {
      try {
        await safeExecFile(
          pyBin,
          [scriptPath, pdfPath, outputPath, String(pageCount)],
          {timeoutMs},
        );
        const stat = await fs.stat(outputPath).catch(() => null);
        if (stat && stat.size > 0) {
          // Also extract plain text preview for the browser preview box
          let preview = '';
          try {
            const res = await safeExecFile('pdftotext', ['-f', '1', '-l', String(pageCount), pdfPath, '-']);
            preview = cleanPdfUnicodeText(res.stdout);
          } catch {
            preview = 'Converted PDF with full vector table, shading, font, and layout preservation.';
          }
          return preview || 'Converted PDF with full vector table, shading, font, and layout preservation.';
        }
      } catch {
        // Try next python binary candidate
      }
    }
  } catch {
    // Fallback to XML coordinate parser if Python/pdf2docx is not available
  }

  const xmlPath = path.join(workDir, 'layout.xml');

  let xmlContent = '';
  try {
    await safeExecFile('pdftohtml', [
      '-xml',
      '-i',
      '-f',
      '1',
      '-l',
      String(pageCount),
      pdfPath,
      xmlPath,
    ]);
    xmlContent = await fs.readFile(xmlPath, 'utf8');
  } catch {
    xmlContent = '';
  }

  const fontSpecs = new Map<string, PdfFontSpec>();
  for (const fm of xmlContent.matchAll(/<fontspec\s+([^/>]+)\/?>/gi)) {
    const attrs = fm[1];
    const id = attrs.match(/\bid="([^"]+)"/)?.[1] || '0';
    const rawSize = Number(attrs.match(/\bsize="([^"]+)"/)?.[1] || 11);
    const family = attrs.match(/\bfamily="([^"]+)"/)?.[1] || 'Calibri';
    const rawColor = (attrs.match(/\bcolor="#?([0-9a-fA-F]{6})"/)?.[1] || '111827').toUpperCase();
    // pdftohtml pixel sizes at 108 DPI -> convert to exact Word points (pt = px * 0.72)
    const sizePt = Math.max(8, Math.min(36, Math.round(rawSize * 0.75 * 2) / 2));
    fontSpecs.set(id, {id, sizePt, family, colorHex: rawColor});
  }

  const pageBlocks = Array.from(
    xmlContent.matchAll(/<page\s+number="(\d+)"[^>]*>([\s\S]*?)<\/page>/gi),
  );

  const docxBodyPagesXml: string[] = [];
  const plainPreviewPages: string[] = [];

  for (let pIdx = 0; pIdx < pageCount; pIdx++) {
    const pageNum = pIdx + 1;
    const pageBlock = pageBlocks.find((pb) => Number(pb[1]) === pageNum);
    const pageXml = pageBlock ? pageBlock[2] : '';

    const fragments: PdfTextFragment[] = [];
    for (const tm of pageXml.matchAll(/<text\s+([^>]+)>([\s\S]*?)<\/text>/gi)) {
      const attrs = tm[1];
      const inner = tm[2];
      const top = Number(attrs.match(/\btop="(-?\d+)"/)?.[1] || 0);
      const left = Number(attrs.match(/\bleft="(-?\d+)"/)?.[1] || 0);
      const width = Number(attrs.match(/\bwidth="(-?\d+)"/)?.[1] || 0);
      const height = Number(attrs.match(/\bheight="(-?\d+)"/)?.[1] || 14);
      const fontId = attrs.match(/\bfont="([^"]+)"/)?.[1] || '0';

      const bold = /<b>/i.test(inner);
      const italic = /<i>/i.test(inner);
      const stripped = inner.replace(/<[^>]+>/g, '');
      const text = cleanPdfUnicodeText(stripped);
      if (!text) continue;

      fragments.push({top, left, width, height, fontId, bold, italic, text});
    }

    // Fallback to Tesseract OCR if this page is a scanned image with < 3 text fragments
    if (fragments.length < 3) {
      const pagePrefix = path.join(workDir, `docx_ocr_${pageNum}`);
      await safeExecFile('pdftoppm', [
        '-png',
        '-r',
        '200',
        '-f',
        String(pageNum),
        '-l',
        String(pageNum),
        '-singlefile',
        pdfPath,
        pagePrefix,
      ]);
      const ocrText = await runTesseractOnImage(`${pagePrefix}.png`, lang, workDir);
      plainPreviewPages.push(ocrText || '');
      const ocrParas = (ocrText || '')
        .split(/\r?\n/)
        .map((line) => {
          const clean = line.trim();
          const isRtl = containsArabicScript(clean);
          const pPr = isRtl ? '<w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr>' : '';
          return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${escapeXml(clean)}</w:t></w:r></w:p>`;
        })
        .join('');
      docxBodyPagesXml.push(ocrParas);
      continue;
    }

    // Sort fragments top-to-bottom, then left-to-right
    fragments.sort((a, b) => (Math.abs(a.top - b.top) <= 5 ? a.left - b.left : a.top - b.top));

    // Group fragments on the same horizontal baseline (within 5px vertical tolerance) into visual lines
    const rawLines: GroupedVisualLine[] = [];
    for (const frag of fragments) {
      const lastLine = rawLines[rawLines.length - 1];
      if (lastLine && Math.abs(frag.top - lastLine.top) <= 5) {
        lastLine.fragments.push(frag);
        lastLine.left = Math.min(lastLine.left, frag.left);
        lastLine.height = Math.max(lastLine.height, frag.height);
      } else {
        rawLines.push({
          top: frag.top,
          height: frag.height,
          left: frag.left,
          fragments: [frag],
        });
      }
    }

    for (const line of rawLines) {
      line.fragments.sort((a, b) => a.left - b.left);
    }

    // Re-attach standalone bullet glyphs (when PDF puts bullet • on its own slightly offset Y-line)
    const lines: GroupedVisualLine[] = [];
    let pendingBulletFrag: PdfTextFragment | null = null;

    for (const line of rawLines) {
      const joinedLineText = line.fragments.map((f) => f.text).join(' ').trim();
      if (line.fragments.length === 1 && isBulletOnlyToken(joinedLineText)) {
        pendingBulletFrag = {...line.fragments[0], text: '•'};
        continue;
      }
      if (pendingBulletFrag) {
        line.fragments.unshift(pendingBulletFrag);
        pendingBulletFrag = null;
      }
      lines.push(line);
    }

    // Identify 2-column Table rows vs. Single-Column Text lines
    // A line is a 2-column table row if it has fragments split across a distinct horizontal column boundary (e.g. col2 starts at left >= 340 with a gap >= 25px)
    const isTwoColumnRow = (line: GroupedVisualLine): {isTable: boolean; col1: PdfTextFragment[]; col2: PdfTextFragment[]} => {
      if (line.fragments.length < 2) return {isTable: false, col1: line.fragments, col2: []};
      // Ignore bullet lines where fragment[0] is just '•'
      if (isBulletOnlyToken(line.fragments[0].text) && line.fragments.length === 2) {
        return {isTable: false, col1: line.fragments, col2: []};
      }
      // Ignore top running header / bottom page number footer
      if (line.top < 75 || line.top > 1130) {
        return {isTable: false, col1: line.fragments, col2: []};
      }

      const splitIdx = line.fragments.findIndex((f, idx) => idx > 0 && f.left >= 340 && f.left - (line.fragments[idx - 1].left + line.fragments[idx - 1].width) >= 18);
      if (splitIdx === -1) return {isTable: false, col1: line.fragments, col2: []};
      return {
        isTable: true,
        col1: line.fragments.slice(0, splitIdx),
        col2: line.fragments.slice(splitIdx),
      };
    };

    const pageXmlItems: string[] = [];
    const pagePreviewLines: string[] = [];

    const renderFragmentsRunXml = (frags: PdfTextFragment[], forceColorHex?: string, forceBold?: boolean): string => {
      return frags
        .map((f, idx) => {
          const spec = fontSpecs.get(f.fontId) || {id: '0', sizePt: 10.5, family: 'Calibri', colorHex: '111827'};
          const halfPts = Math.round(spec.sizePt * 2);
          const color = forceColorHex || spec.colorHex;
          const isB = forceBold || f.bold;
          const prefixSpace = idx > 0 && !isBulletOnlyToken(frags[idx - 1].text) ? ' ' : idx > 0 ? '  ' : '';
          return `<w:r>
            <w:rPr>
              <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/>
              ${isB ? '<w:b/>' : ''}
              ${f.italic ? '<w:i/>' : ''}
              <w:color w:val="${color}"/>
              <w:sz w:val="${halfPts}"/>
              <w:szCs w:val="${halfPts}"/>
            </w:rPr>
            <w:t xml:space="preserve">${escapeXml(prefixSpace + f.text)}</w:t>
          </w:r>`;
        })
        .join('');
    };

    let idx = 0;
    while (idx < lines.length) {
      const current = lines[idx];
      const rowCheck = isTwoColumnRow(current);

      // 1. TABLE RECONSTRUCTION PATH: Group consecutive 2-column rows (and wrapped continuation lines inside the table) into a real Word <w:tbl>
      if (rowCheck.isTable) {
        const tableRows: Array<{col1: PdfTextFragment[]; col2: PdfTextFragment[]; isHeader: boolean}> = [];

        while (idx < lines.length) {
          const cand = lines[idx];
          const candCheck = isTwoColumnRow(cand);

          if (candCheck.isTable) {
            const firstSpec = fontSpecs.get(cand.fragments[0].fontId);
            const isWhiteHeader =
              tableRows.length === 0 &&
              (firstSpec?.colorHex === 'FFFFFF' || cand.fragments.every((f) => f.bold));

            tableRows.push({
              col1: [...candCheck.col1],
              col2: [...candCheck.col2],
              isHeader: isWhiteHeader || tableRows.length === 0,
            });
            idx++;
          } else if (
            tableRows.length > 0 &&
            cand.top - lines[idx - 1].top <= 24 &&
            cand.left >= 340 &&
            cand.fragments[0] &&
            (fontSpecs.get(cand.fragments[0].fontId)?.sizePt ?? 11) <= 10.5
          ) {
            // Wrapped continuation line belonging to Column 2 of the previous table row
            const prevRow = tableRows[tableRows.length - 1];
            prevRow.col2.push(...cand.fragments);
            idx++;
          } else if (
            tableRows.length > 0 &&
            cand.top - lines[idx - 1].top <= 22 &&
            cand.left >= 120 &&
            cand.left < 340 &&
            cand.fragments.length === 1 &&
            (fontSpecs.get(cand.fragments[0].fontId)?.sizePt ?? 11) <= 10.5
          ) {
            // Wrapped continuation line belonging to Column 1 of the previous table row
            const prevRow = tableRows[tableRows.length - 1];
            prevRow.col1.push(...cand.fragments);
            idx++;
          } else {
            break;
          }
        }

        if (tableRows.length >= 2) {
          const rowsXml = tableRows
            .map((tr) => {
              const shd = tr.isHeader
                ? '<w:shd w:val="clear" w:color="auto" w:fill="172554"/>'
                : '<w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/>';
              const textColor = tr.isHeader ? 'FFFFFF' : undefined;
              const col1Runs = renderFragmentsRunXml(tr.col1, textColor, tr.isHeader);
              const col2Runs = renderFragmentsRunXml(tr.col2, textColor, tr.isHeader);

              pagePreviewLines.push(
                `| ${tr.col1.map((f) => f.text).join(' ')} | ${tr.col2.map((f) => f.text).join(' ')} |`,
              );

              return `<w:tr>
                <w:tc>
                  <w:tcPr><w:tcW w:w="3200" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="100" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tcMar></w:tcPr>
                  <w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${col1Runs}</w:p>
                </w:tc>
                <w:tc>
                  <w:tcPr><w:tcW w:w="6160" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="100" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tcMar></w:tcPr>
                  <w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${col2Runs}</w:p>
                </w:tc>
              </w:tr>`;
            })
            .join('');

          pageXmlItems.push(`<w:tbl>
            <w:tblPr>
              <w:tblW w:w="9360" w:type="dxa"/>
              <w:tblBorders>
                <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
                <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
                <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
                <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
                <w:insideH w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
                <w:insideV w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
              </w:tblBorders>
            </w:tblPr>
            ${rowsXml}
          </w:tbl>
          <w:p><w:pPr><w:spacing w:before="60" w:after="60"/></w:pPr></w:p>`);
          continue;
        }
      }

      // 2. PARAGRAPH, HEADING & BULLET MERGING PATH
      // Merge consecutive wrapped lines that belong to the same paragraph or bullet item
      const mergedFrags: PdfTextFragment[] = [...current.fragments];
      const firstFrag = current.fragments[0];
      const firstSpec = fontSpecs.get(firstFrag?.fontId || '0') || {
        id: '0',
        sizePt: 11,
        family: 'Calibri',
        colorHex: '111827',
      };
      const isHeading = firstSpec.sizePt >= 13;
      const isBullet = isBulletOnlyToken(firstFrag?.text || '');
      const isHeaderOrFooter = current.top < 75 || current.top > 1130;

      let lastTop = current.top;
      idx++;

      if (!isHeading && !isHeaderOrFooter) {
        while (idx < lines.length) {
          const nextLine = lines[idx];
          if (isTwoColumnRow(nextLine).isTable) break;
          const nextFirst = nextLine.fragments[0];
          const nextSpec = fontSpecs.get(nextFirst?.fontId || '0');
          const nextIsBullet = isBulletOnlyToken(nextFirst?.text || '');
          const nextIsHeading = (nextSpec?.sizePt ?? 11) >= 13;
          const vGap = nextLine.top - lastTop;

          // If the next line is a wrapped continuation of this bullet or body paragraph (vGap <= 23px, same font size, not starting a new bullet or heading)
          if (
            !nextIsBullet &&
            !nextIsHeading &&
            vGap > 0 &&
            vGap <= 23 &&
            Math.abs((nextSpec?.sizePt ?? 11) - firstSpec.sizePt) <= 1 &&
            nextLine.top <= 1130
          ) {
            mergedFrags.push(...nextLine.fragments);
            lastTop = nextLine.top;
            idx++;
          } else {
            break;
          }
        }
      }

      const fullParaText = mergedFrags.map((f) => f.text).join(' ');
      pagePreviewLines.push(fullParaText);

      const isRtl = containsArabicScript(fullParaText);
      const jc =
        current.top < 75
          ? '<w:jc w:val="right"/>'
          : current.top > 1130
            ? '<w:jc w:val="center"/>'
            : isRtl
              ? '<w:bidi/><w:jc w:val="right"/>'
              : '';
      const indent = isBullet ? '<w:ind w:left="360" w:hanging="240"/>' : '';
      const spacingBefore = isHeading ? 220 : isBullet ? 60 : 100;
      const spacingAfter = isHeading ? 100 : isBullet ? 60 : 120;

      pageXmlItems.push(`<w:p>
        <w:pPr>
          <w:spacing w:before="${spacingBefore}" w:after="${spacingAfter}" w:line="276" w:lineRule="auto"/>
          ${indent}
          ${jc}
        </w:pPr>
        ${renderFragmentsRunXml(mergedFrags)}
      </w:p>`);
    }

    if (pIdx < pageCount - 1) {
      pageXmlItems.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }

    docxBodyPagesXml.push(pageXmlItems.join('\n'));
    plainPreviewPages.push(`--- Page ${pageNum} ---\n${pagePreviewLines.join('\n')}`);
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${docxBodyPagesXml.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(outputPath);
    const archive = archiver('zip', {zlib: {level: 6}});
    out.on('close', () => resolve());
    archive.on('error', (err) => reject(err));
    archive.pipe(out);

    archive.append(contentTypesXml, {name: '[Content_Types].xml'});
    archive.append(relsXml, {name: '_rels/.rels'});
    archive.append(documentXml, {name: 'word/document.xml'});
    archive.finalize();
  });

  return plainPreviewPages.join('\n\n');
}

export async function runOcrEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
  limits?: WorkerPlanLimits;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir, limits = DEFAULT_WORKER_LIMITS} = params;
  const maxOcrPages = limits.ocrMaxPages;
  const input = inputs[0];
  if (!input) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No input file provided for OCR.', 400);
  }

  const lang = await resolveVerifiedLanguage(settings.language);
  const baseName = stripExtension(input.originalName);

  if (toolId === 'image-to-text' || toolId === 'image-to-docx') {
    const realWorkDir = await fs.realpath(workDir);
    const normalizedPngPath = path.join(realWorkDir, 'ocr_input.png');

    const rotatedBuffer = await sharp(input.localPath, {
      limitInputPixels: 25_000_000,
    })
      .rotate()
      .flatten({background: '#FFFFFF'})
      .png()
      .toBuffer();

    const finalPngBuffer = await sharp(rotatedBuffer)
      .extend({
        top: 20,
        bottom: 20,
        left: 20,
        right: 20,
        background: '#FFFFFF',
      })
      .png({compressionLevel: 6})
      .toBuffer();

    await fs.writeFile(normalizedPngPath, finalPngBuffer);

    const extractedText = await runTesseractOnImage(normalizedPngPath, lang, realWorkDir);
    const finalText = extractedText || '[No readable text detected in image]';

    if (toolId === 'image-to-docx') {
      const docxFilename = `${baseName}.docx`;
      const docxPath = path.join(realWorkDir, docxFilename);
      await buildDocxFromText(finalText, docxPath);

      return {
        extractedText: finalText,
        outputs: [
          {
            localPath: docxPath,
            filename: docxFilename,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            isArchive: false,
            sequenceOrder: 1,
          },
        ],
      };
    }

    const txtFilename = `${baseName}-ocr.txt`;
    const txtPath = path.join(realWorkDir, txtFilename);
    await fs.writeFile(txtPath, finalText, 'utf8');

    return {
      extractedText: finalText,
      outputs: [
        {
          localPath: txtPath,
          filename: txtFilename,
          mimeType: 'text/plain',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'pdf-to-docx') {
    const realWorkDir = await fs.realpath(workDir);
    const pdfBytes = await fs.readFile(input.localPath);
    let pageCount = 1;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: false});
      pageCount = Math.max(1, pdfDoc.getPageCount());
    } catch {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'Encrypted or unreadable PDF cannot be converted to Word.',
        400,
      );
    }

    if (pageCount > maxOcrPages) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `PDF has ${pageCount} pages, exceeding the ${maxOcrPages}-page limit for your ${limits.planId} plan. Upgrade your plan or use Split PDF first.`,
        400,
      );
    }

    const docxFilename = `${baseName}.docx`;
    const docxPath = path.join(realWorkDir, docxFilename);
    const previewText = await convertPdfToStyledDocx({
      pdfPath: input.localPath,
      outputPath: docxPath,
      workDir: realWorkDir,
      pageCount,
      lang,
      timeoutMs: limits.timeoutMs,
    });

    return {
      extractedText: previewText,
      outputs: [
        {
          localPath: docxPath,
          filename: docxFilename,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'pdf-to-text') {
    const realWorkDir = await fs.realpath(workDir);
    const pdfBytes = await fs.readFile(input.localPath);
    let pageCount = 1;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: false});
      pageCount = Math.max(1, pdfDoc.getPageCount());
    } catch {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'Encrypted or unreadable PDF cannot be processed by PDF to Text.',
        400,
      );
    }

    if (pageCount > maxOcrPages) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `PDF has ${pageCount} pages, exceeding the ${maxOcrPages}-page limit for your ${limits.planId} plan. Upgrade your plan or use Split PDF first.`,
        400,
      );
    }

    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      let nativeText = '';
      try {
        const res = await safeExecFile('pdftotext', [
          '-f',
          String(pageNum),
          '-l',
          String(pageNum),
          input.localPath,
          '-',
        ]);
        nativeText = res.stdout;
      } catch {
        nativeText = '';
      }

      const cleanedNative = nativeText.replace(/\s+/g, ' ').trim();
      if (cleanedNative.length >= 20) {
        pageTexts.push(`--- Page ${pageNum} ---\n${nativeText.trim()}`);
        continue;
      }

      const pagePrefix = path.join(realWorkDir, `ocr_page_${pageNum}`);
      await safeExecFile('pdftoppm', [
        '-png',
        '-r',
        '200',
        '-f',
        String(pageNum),
        '-l',
        String(pageNum),
        '-singlefile',
        input.localPath,
        pagePrefix,
      ]);

      const renderedPng = `${pagePrefix}.png`;
      const ocrText = await runTesseractOnImage(renderedPng, lang, realWorkDir);
      pageTexts.push(`--- Page ${pageNum} ---\n${ocrText || '[No text detected on page]'}`);
    }

    const combinedText = pageTexts.join('\n\n');

    const txtFilename = `${baseName}-extracted.txt`;
    const txtPath = path.join(realWorkDir, txtFilename);
    await fs.writeFile(txtPath, combinedText, 'utf8');

    return {
      extractedText: combinedText,
      outputs: [
        {
          localPath: txtPath,
          filename: txtFilename,
          mimeType: 'text/plain',
          isArchive: false,
          sequenceOrder: 1,
        },
      ],
    };
  }

  if (toolId === 'searchable-pdf') {
    if (!env.ENABLE_SEARCHABLE_PDF) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Searchable PDF tool is currently disabled.', 400);
    }

    const pdfBytes = await fs.readFile(input.localPath);
    const srcDoc = await PDFDocument.load(pdfBytes, {ignoreEncryption: false});
    const pageCount = srcDoc.getPageCount();
    if (pageCount > maxOcrPages) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `Searchable PDF is capped at ${maxOcrPages} pages on your ${limits.planId} plan.`,
        400,
      );
    }

    const realWorkDir = await fs.realpath(workDir);
    const finalPdf = await PDFDocument.create();
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const prefix = path.join(realWorkDir, `spdf_${pageNum}`);
      await safeExecFile('pdftoppm', [
        '-png',
        '-r',
        '200',
        '-f',
        String(pageNum),
        '-l',
        String(pageNum),
        '-singlefile',
        input.localPath,
        prefix,
      ]);
      const pngPath = `${prefix}.png`;
      const outBase = path.join(realWorkDir, `ocr_pdf_${pageNum}`);
      await safeExecFile('tesseract', [pngPath, outBase, '-l', lang, 'pdf'], {
        timeoutMs: 45_000,
      });

      const pagePdfBytes = await fs.readFile(`${outBase}.pdf`);
      const singlePdf = await PDFDocument.load(pagePdfBytes);
      const [copied] = await finalPdf.copyPages(singlePdf, [0]);
      finalPdf.addPage(copied);
    }

    const outputFilename = `${baseName}-searchable.pdf`;
    const outputPath = path.join(workDir, outputFilename);
    await fs.writeFile(outputPath, await finalPdf.save());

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

  throw new AppError('UNSUPPORTED_FORMAT', `Unsupported OCR tool: ${toolId}`, 400);
}