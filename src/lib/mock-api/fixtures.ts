import {type ToolConfig} from '@/config/tools';
import {type JobOutputItem, type ToolSettings} from '@/contracts/api';
import {parsePageRanges} from '@/lib/tool-validation';

export const MOCK_DEMO_LABEL = '[DEMO FIXTURE - NO REAL FILE CONVERTED]';

export const SAMPLE_OCR_IMAGE_TEXT = `INVOICE #FC-2026-0418
Date: November 21, 2026
Vendor: Northwind Logistics Supplies

Description               Qty     Amount
----------------------------------------
Thermal Shipping Labels     4     $48.00
Archival Document Folders  10     $32.50
Subtotal                          $80.50

${MOCK_DEMO_LABEL}`;

export const SAMPLE_OCR_PDF_TEXT = `--- Page 1 ---
Quarterly Operations Summary (Demo Fixture)
All regional checkpoints completed within target window.
Primary focus for Q4: document normalization and archive cleanup.

--- Page 2 ---
Scanned Appendix (OCR Fallback Applied)
Reference Code: NW-8841-R2
Verification Status: Pending final manual sign-off.

${MOCK_DEMO_LABEL}`;

function stripExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? filename : filename.slice(0, idx);
}

export function buildMockOutputsForTool(params: {
  tool: ToolConfig;
  jobId: string;
  inputFilenames: string[];
  originalTotalBytes: number;
  settings: ToolSettings;
}): {
  outputs: JobOutputItem[];
  archiveOutput?: JobOutputItem;
  extractedText?: string;
} {
  const {tool, jobId, inputFilenames, originalTotalBytes, settings} = params;
  const primaryBase = stripExt(inputFilenames[0] || 'sample-file');
  const safeBase = primaryBase.replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';

  switch (tool.toolId) {
    case 'jpg-to-png':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.png`,
            mimeType: 'image/png',
            sizeBytes: Math.max(12_400, Math.round(originalTotalBytes * 1.18)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1280},
          },
        ],
      };

    case 'png-to-jpg':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(8_400, Math.round(originalTotalBytes * 0.44)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1280},
          },
        ],
      };

    case 'webp-to-jpg':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(9_200, Math.round(originalTotalBytes * 1.12)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1600, height: 1066},
          },
        ],
      };

    case 'jpg-to-webp': {
      const q = settings.quality ?? 80;
      const factor = Math.max(0.22, Math.min(0.68, q / 150));
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.webp`,
            mimeType: 'image/webp',
            sizeBytes: Math.max(6_500, Math.round(originalTotalBytes * factor)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1280},
          },
        ],
      };
    }

    case 'image-compressor': {
      const q = settings.quality ?? 75;
      const factor = Math.max(0.24, Math.min(0.75, q / 135));
      const ext = inputFilenames[0]?.toLowerCase().endsWith('.png')
        ? 'png'
        : inputFilenames[0]?.toLowerCase().endsWith('.webp')
          ? 'webp'
          : 'jpg';
      const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-compressed.${ext}`,
            mimeType,
            sizeBytes: Math.max(5_200, Math.round(originalTotalBytes * factor)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1280},
          },
        ],
      };
    }

    case 'image-resizer': {
      const width = settings.width ?? 1200;
      const height = settings.height ?? 800;
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-${width}x${height}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(4_800, Math.round(originalTotalBytes * 0.52)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width, height},
          },
        ],
      };
    }

    case 'png-to-webp':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.webp`,
            mimeType: 'image/webp',
            sizeBytes: Math.max(5_400, Math.round(originalTotalBytes * 0.48)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1080},
          },
        ],
      };

    case 'webp-to-png':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.png`,
            mimeType: 'image/png',
            sizeBytes: Math.max(14_000, Math.round(originalTotalBytes * 1.35)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1600, height: 1066},
          },
        ],
      };

    case 'heic-to-jpg':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(18_000, Math.round(originalTotalBytes * 0.82)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 3024, height: 4032},
          },
        ],
      };

    case 'crop-image':
    case 'rotate-image':
    case 'flip-image':
    case 'watermark-image':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-${tool.toolId}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(9_500, Math.round(originalTotalBytes * 0.88)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1200, height: 900},
          },
        ],
      };

    case 'image-metadata': {
      const report = `IMAGE METADATA REPORT\nFilename: ${safeBase}\nFormat: JPEG\nDimensions: 1920 x 1080 px\nColor Space: srgb\nEXIF Present Before Scrub: Yes\nAction Applied: Stripped all EXIF, GPS, XMP, and ICC private metadata.\n\n${MOCK_DEMO_LABEL}`;
      return {
        extractedText: report,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-scrubbed.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(8_000, Math.round(originalTotalBytes * 0.94)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1080},
          },
        ],
      };
    }

    case 'image-base64': {
      const b64 = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==\n\n${MOCK_DEMO_LABEL}`;
      return {
        extractedText: b64,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-base64.txt`,
            mimeType: 'text/plain',
            sizeBytes: b64.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
    }

    case 'favicon-generator': {
      const outputs: JobOutputItem[] = [
        {
          outputId: `out_${jobId}_ico`,
          uploadId: `upl_out_${jobId}_ico`,
          filename: 'favicon.ico',
          mimeType: 'image/x-icon',
          sizeBytes: 15_406,
          sequenceOrder: 1,
          isArchive: false,
          dimensions: {width: 48, height: 48},
        },
        {
          outputId: `out_${jobId}_32`,
          uploadId: `upl_out_${jobId}_32`,
          filename: 'favicon-32x32.png',
          mimeType: 'image/png',
          sizeBytes: 2_480,
          sequenceOrder: 2,
          isArchive: false,
          dimensions: {width: 32, height: 32},
        },
        {
          outputId: `out_${jobId}_180`,
          uploadId: `upl_out_${jobId}_180`,
          filename: 'apple-touch-icon-180x180.png',
          mimeType: 'image/png',
          sizeBytes: 12_900,
          sequenceOrder: 3,
          isArchive: false,
          dimensions: {width: 180, height: 180},
        },
      ];
      return {
        outputs,
        archiveOutput: {
          outputId: `out_${jobId}_zip`,
          filename: `${safeBase}-favicons.zip`,
          mimeType: 'application/zip',
          sizeBytes: 30_786,
          sequenceOrder: 4,
          isArchive: true,
        },
      };
    }

    case 'avif-to-jpg':
    case 'svg-to-jpg':
    case 'tiff-to-jpg':
    case 'image-grayscale':
    case 'invert-image':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.jpg`,
            mimeType: 'image/jpeg',
            sizeBytes: Math.max(9_200, Math.round(originalTotalBytes * 0.72)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1200, height: 900},
          },
        ],
      };

    case 'avif-to-png':
    case 'svg-to-png':
    case 'tiff-to-png':
    case 'heic-to-png':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.png`,
            mimeType: 'image/png',
            sizeBytes: Math.max(12_800, Math.round(originalTotalBytes * 1.1)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1024, height: 1024},
          },
        ],
      };

    case 'image-to-avif':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.avif`,
            mimeType: 'image/avif',
            sizeBytes: Math.max(4_800, Math.round(originalTotalBytes * 0.38)),
            sequenceOrder: 1,
            isArchive: false,
            dimensions: {width: 1920, height: 1080},
          },
        ],
      };

    case 'tiff-to-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(22_000, Math.round(originalTotalBytes * 0.65)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'xlsx-to-csv':
    case 'json-to-csv': {
      const sampleCsv = `id,name,status\n1,Alpha,active\n2,Beta,completed\n# ${MOCK_DEMO_LABEL}`;
      return {
        extractedText: sampleCsv,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.csv`,
            mimeType: 'text/csv',
            sizeBytes: sampleCsv.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
    }

    case 'csv-to-json': {
      const sampleJson = JSON.stringify(
        [
          {id: 1, name: 'Alpha', status: 'active'},
          {id: 2, name: 'Beta', status: 'completed'},
        ],
        null,
        2,
      );
      return {
        extractedText: `${sampleJson}\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.json`,
            mimeType: 'application/json',
            sizeBytes: sampleJson.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
    }

    case 'markdown-to-html': {
      const sampleHtml = `<!DOCTYPE html>\n<html><body><h1>Sample Rendered Markdown</h1><p>${MOCK_DEMO_LABEL}</p></body></html>`;
      return {
        extractedText: sampleHtml,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.html`,
            mimeType: 'text/html',
            sizeBytes: sampleHtml.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
    }

    case 'images-to-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-bundle.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(24_000, Math.round(originalTotalBytes * 0.85)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'merge-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `merged-${inputFilenames.length}-docs.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(32_000, Math.round(originalTotalBytes * 0.96)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'split-pdf': {
      const parsed =
        settings.pageRangeMode === 'CUSTOM' && settings.pageRanges
          ? parsePageRanges(settings.pageRanges, 50)
          : {valid: true, pages: [1, 2, 3]};
      const count = settings.pageRangeMode === 'INDIVIDUAL' ? 4 : Math.max(2, Math.min(4, parsed.pages.length || 2));
      const outputs: JobOutputItem[] = Array.from({length: count}, (_, i) => ({
        outputId: `out_${jobId}_${i + 1}`,
        uploadId: `upl_out_${jobId}_${i + 1}`,
        filename: `${safeBase}-part-${i + 1}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: Math.max(11_000, Math.round(originalTotalBytes / count)),
        sequenceOrder: i + 1,
        isArchive: false,
      }));
      return {
        outputs,
        archiveOutput: {
          outputId: `out_${jobId}_zip`,
          filename: `${safeBase}-split-pages.zip`,
          mimeType: 'application/zip',
          sizeBytes: outputs.reduce((sum, item) => sum + item.sizeBytes, 0),
          sequenceOrder: outputs.length + 1,
          isArchive: true,
        },
      };
    }

    case 'pdf-to-jpg': {
      const parsed =
        settings.pageRangeMode === 'CUSTOM' && settings.pageRanges
          ? parsePageRanges(settings.pageRanges, 10)
          : {valid: true, pages: [1, 2, 3]};
      const pages = parsed.pages.length > 0 ? parsed.pages.slice(0, 10) : [1, 2, 3];
      const dpi = settings.dpi ?? 150;
      const dims = dpi === 300 ? {width: 2480, height: 3508} : {width: 1240, height: 1754};
      const outputs: JobOutputItem[] = pages.map((pageNum, i) => ({
        outputId: `out_${jobId}_${i + 1}`,
        uploadId: `upl_out_${jobId}_${i + 1}`,
        filename: `${safeBase}-page-${pageNum}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: dpi === 300 ? 310_400 : 142_800,
        sequenceOrder: i + 1,
        isArchive: false,
        dimensions: dims,
      }));
      return {
        outputs,
        archiveOutput:
          outputs.length > 1
            ? {
                outputId: `out_${jobId}_zip`,
                filename: `${safeBase}-pages-jpg.zip`,
                mimeType: 'application/zip',
                sizeBytes: outputs.reduce((sum, item) => sum + item.sizeBytes, 0),
                sequenceOrder: outputs.length + 1,
                isArchive: true,
              }
            : undefined,
      };
    }

    case 'compress-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-compressed.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(12_000, Math.round(originalTotalBytes * 0.58)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'pdf-to-png':
    case 'extract-pdf-images': {
      const outputs: JobOutputItem[] = [1, 2].map((n) => ({
        outputId: `out_${jobId}_${n}`,
        uploadId: `upl_out_${jobId}_${n}`,
        filename: `${safeBase}-image-${n}.png`,
        mimeType: 'image/png',
        sizeBytes: 185_000,
        sequenceOrder: n,
        isArchive: false,
        dimensions: {width: 1240, height: 1754},
      }));
      return {
        outputs,
        archiveOutput: {
          outputId: `out_${jobId}_zip`,
          filename: `${safeBase}-pngs.zip`,
          mimeType: 'application/zip',
          sizeBytes: 370_000,
          sequenceOrder: 3,
          isArchive: true,
        },
      };
    }

    case 'rotate-pdf':
    case 'organize-pdf':
    case 'delete-pdf-pages':
    case 'watermark-pdf':
    case 'page-numbers-pdf':
    case 'protect-pdf':
    case 'unlock-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-${tool.toolId}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(15_000, Math.round(originalTotalBytes * 0.92)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'docx-to-pdf':
    case 'xlsx-to-pdf':
    case 'pptx-to-pdf':
    case 'html-to-pdf':
    case 'txt-to-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(18_400, Math.round(originalTotalBytes * 0.9)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'csv-to-xlsx':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.xlsx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            sizeBytes: Math.max(9_200, Math.round(originalTotalBytes * 1.15)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'add-signature-pdf':
    case 'pdf-grayscale':
    case 'crop-pdf-margins':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-${tool.toolId}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(16_000, Math.round(originalTotalBytes * 0.94)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'flatten-pdf':
    case 'pdf-repair':
    case 'privacy-scrub': {
      const report = `=== VERIFICATION REPORT (${tool.title}) ===\nStatus: VERIFIED CLEAN\nDetails: Inspected headers, removed private metadata/fields, and re-verified output integrity.\n\n${MOCK_DEMO_LABEL}`;
      return {
        extractedText: report,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-verified.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(15_000, Math.round(originalTotalBytes * 0.92)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
    }

    case 'create-zip':
      return {
        extractedText: `=== CREATED ZIP ARCHIVE MANIFEST (${inputFilenames.length} files) ===\n${inputFilenames.join('\n')}\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-archive.zip`,
            mimeType: 'application/zip',
            sizeBytes: Math.max(10_000, Math.round(originalTotalBytes * 0.78)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'extract-zip':
      return {
        extractedText: `=== EXTRACTED ZIP CONTENTS (2 files) ===\n1. document-1.pdf\n2. summary.txt\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: 'document-1.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 42_000,
            sequenceOrder: 1,
            isArchive: false,
          },
          {
            outputId: `out_${jobId}_2`,
            uploadId: `upl_out_${jobId}_2`,
            filename: 'summary.txt',
            mimeType: 'text/plain',
            sizeBytes: 1_280,
            sequenceOrder: 2,
            isArchive: false,
          },
        ],
      };

    case 'pdf-to-docx':
      return {
        extractedText: SAMPLE_OCR_PDF_TEXT,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.docx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            sizeBytes: 18_400,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'pdf-table-extractor':
      return {
        extractedText: `Item,Qty,Total\nThermal Labels,4,$48.00\nArchival Folders,10,$32.50\n# ${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-tables.xlsx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            sizeBytes: 11_200,
            sequenceOrder: 1,
            isArchive: false,
          },
          {
            outputId: `out_${jobId}_2`,
            uploadId: `upl_out_${jobId}_2`,
            filename: `${safeBase}-tables.csv`,
            mimeType: 'text/csv',
            sizeBytes: 420,
            sequenceOrder: 2,
            isArchive: false,
          },
        ],
      };

    case 'json-to-xlsx':
      return {
        extractedText: `id,name,status\n1,Alpha,active\n2,Beta,completed\n# ${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.xlsx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            sizeBytes: 10_400,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'markdown-to-pdf':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: 19_600,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'epub-to-pdf':
      return {
        extractedText: `Chapter 1 — Introduction\nSample DRM-free EPUB chapter preview.\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: 34_200,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'epub-to-txt':
      return {
        extractedText: `Chapter 1 — Introduction\nSample extracted plain text from DRM-free EPUB.\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.txt`,
            mimeType: 'text/plain',
            sizeBytes: 12_400,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };

    case 'extract-tar-gz':
      return {
        extractedText: `=== EXTRACTED TAR/GZ CONTENTS (2 files) ===\n1. README.md\n2. config.json\n\n${MOCK_DEMO_LABEL}`,
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: 'README.md',
            mimeType: 'text/markdown',
            sizeBytes: 2_048,
            sequenceOrder: 1,
            isArchive: false,
          },
          {
            outputId: `out_${jobId}_2`,
            uploadId: `upl_out_${jobId}_2`,
            filename: 'config.json',
            mimeType: 'application/json',
            sizeBytes: 980,
            sequenceOrder: 2,
            isArchive: false,
          },
        ],
      };

    case 'image-to-text':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-ocr.txt`,
            mimeType: 'text/plain',
            sizeBytes: SAMPLE_OCR_IMAGE_TEXT.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
        extractedText: SAMPLE_OCR_IMAGE_TEXT,
      };

    case 'image-to-docx':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}.docx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            sizeBytes: 14_820,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
        extractedText: SAMPLE_OCR_IMAGE_TEXT,
      };

    case 'pdf-to-text':
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-extracted.txt`,
            mimeType: 'text/plain',
            sizeBytes: SAMPLE_OCR_PDF_TEXT.length,
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
        extractedText: SAMPLE_OCR_PDF_TEXT,
      };

    case 'searchable-pdf':
    default:
      return {
        outputs: [
          {
            outputId: `out_${jobId}_1`,
            uploadId: `upl_out_${jobId}_1`,
            filename: `${safeBase}-searchable.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: Math.max(25_000, Math.round(originalTotalBytes * 1.08)),
            sequenceOrder: 1,
            isArchive: false,
          },
        ],
      };
  }
}
