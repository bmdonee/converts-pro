import {PDFDocument} from 'pdf-lib';
import {type ToolConfig} from '@/config/tools';
import {parsePageRanges} from '@/lib/tool-validation';
import {
  FileConvertApiError,
  type JobOutputItem,
  type JobStatusResponse,
  type ToolSettings,
} from '@/contracts/api';
function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  const raw = idx === -1 ? filename : filename.slice(0, idx);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
}

const MAX_LOCAL_FILE_BYTES = 20 * 1024 * 1024; // 20 MB conservative browser memory cap
const MAX_LOCAL_PIXELS = 25_000_000; // 25 MP cap

function loadImageElement(file: File): Promise<{img: HTMLImageElement; objectUrl: string}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({img, objectUrl});
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new FileConvertApiError({
          code: 'INVALID_FILE_SIGNATURE',
          message: 'Browser could not decode this image file. Verify the file is a valid image.',
          statusCode: 400,
        }),
      );
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new FileConvertApiError({
              code: 'PROCESSING_FAILED',
              message: `Browser canvas could not encode ${mimeType}. Switch to Cloud Worker mode if your browser lacks encoder support.`,
              statusCode: 400,
            }),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export interface LocalJobExecutionResult {
  job: JobStatusResponse;
  localOutputBlobs: Map<string, {blob: Blob; filename: string}>;
}

export async function executeLocalBrowserJob(params: {
  tool: ToolConfig;
  files: File[];
  settings: ToolSettings;
  onStage?: (stage: string, progress: number) => void;
}): Promise<LocalJobExecutionResult> {
  const {tool, files, settings, onStage} = params;
  const file = files[0];
  if (!file) {
    throw new FileConvertApiError({
      code: 'UNSUPPORTED_FORMAT',
      message: 'Select a file to process locally.',
      statusCode: 400,
    });
  }

  if (file.size > MAX_LOCAL_FILE_BYTES) {
    throw new FileConvertApiError({
      code: 'FILE_TOO_LARGE',
      message: `File size exceeds the 20 MB browser-local memory safety limit. Switch to Cloud Worker mode to process up to 25 MB.`,
      statusCode: 400,
    });
  }

  const jobId = `local_${Date.now().toString(36)}`;
  const baseName = stripExtension(file.name);
  const localOutputBlobs = new Map<string, {blob: Blob; filename: string}>();
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  // Local Browser PDF Merge & Split Path (Zero Upload)
  if (tool.toolId === 'merge-pdf' || tool.toolId === 'split-pdf') {
    const totalBytes = files.reduce((s, f) => s + f.size, 0);
    if (totalBytes > MAX_LOCAL_FILE_BYTES) {
      throw new FileConvertApiError({
        code: 'FILE_TOO_LARGE',
        message: 'Combined PDF size exceeds the 20 MB browser-local safety cap. Switch to Cloud Worker mode to process up to 50 MB.',
        statusCode: 400,
      });
    }

    if (tool.toolId === 'merge-pdf') {
      onStage?.('Merging PDFs locally in browser (Zero Upload)', 45);
      const mergedPdf = await PDFDocument.create();
      let totalPages = 0;

      for (const f of files) {
        const buf = await f.arrayBuffer();
        let srcDoc: PDFDocument;
        try {
          srcDoc = await PDFDocument.load(buf, {ignoreEncryption: false});
        } catch {
          throw new FileConvertApiError({
            code: 'UNSUPPORTED_FORMAT',
            message: `"${f.name}" is encrypted or unreadable. Unlock it first.`,
            statusCode: 400,
          });
        }
        totalPages += srcDoc.getPageCount();
        if (totalPages > 50) {
          throw new FileConvertApiError({
            code: 'UNSUPPORTED_FORMAT',
            message: `Combined PDF page count (${totalPages}) exceeds the 50-page limit.`,
            statusCode: 400,
          });
        }
        const copied = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const p of copied) mergedPdf.addPage(p);
      }

      onStage?.('Saving merged PDF locally', 85);
      const outBytes = await mergedPdf.save();
      const outBlob = new Blob([new Uint8Array(outBytes)], {type: 'application/pdf'});
      const outId = `out_${jobId}_1`;
      const filename = `merged-${files.length}-documents.pdf`;
      localOutputBlobs.set(outId, {blob: outBlob, filename});

      return {
        localOutputBlobs,
        job: {
          jobId,
          toolId: tool.toolId,
          status: 'completed',
          stage: 'Completed locally in browser (Zero Upload)',
          progress: 100,
          createdAt,
          expiresAt,
          originalTotalBytes: totalBytes,
          inputSummary: files.map((f, idx) => ({
            uploadId: `local_in_${idx + 1}`,
            filename: f.name,
            mimeType: 'application/pdf',
            sizeBytes: f.size,
            sequenceOrder: idx + 1,
          })),
          outputs: [
            {
              outputId: outId,
              filename,
              mimeType: 'application/pdf',
              sizeBytes: outBlob.size,
              sequenceOrder: 1,
              isArchive: false,
            },
          ],
        },
      };
    }

    // Local Split PDF
    onStage?.('Splitting PDF locally in browser (Zero Upload)', 50);
    const buf = await file.arrayBuffer();
    let srcDoc: PDFDocument;
    try {
      srcDoc = await PDFDocument.load(buf, {ignoreEncryption: false});
    } catch {
      throw new FileConvertApiError({
        code: 'UNSUPPORTED_FORMAT',
        message: 'PDF is password-protected or unreadable.',
        statusCode: 400,
      });
    }

    const totalPages = srcDoc.getPageCount();
    const mode = (settings.pageRangeMode || 'CUSTOM').toUpperCase();
    let pagesToExtract: number[] = [];

    if (mode === 'INDIVIDUAL') {
      pagesToExtract = Array.from({length: Math.min(totalPages, 20)}, (_, i) => i + 1);
    } else {
      const parsed = parsePageRanges(settings.pageRanges || '1', Math.min(totalPages, 50));
      if (!parsed.valid) {
        throw new FileConvertApiError({
          code: 'UNSUPPORTED_FORMAT',
          message: parsed.error || 'Invalid page range.',
          statusCode: 400,
        });
      }
      pagesToExtract = parsed.pages;
    }

    const outputs: JobOutputItem[] = [];
    if (mode === 'INDIVIDUAL') {
      for (let i = 0; i < pagesToExtract.length; i++) {
        const pNum = pagesToExtract[i];
        const partDoc = await PDFDocument.create();
        const [copied] = await partDoc.copyPages(srcDoc, [pNum - 1]);
        partDoc.addPage(copied);
        const partBytes = await partDoc.save();
        const partBlob = new Blob([new Uint8Array(partBytes)], {type: 'application/pdf'});
        const outId = `out_${jobId}_${i + 1}`;
        const filename = `${baseName}-page-${pNum}.pdf`;
        localOutputBlobs.set(outId, {blob: partBlob, filename});
        outputs.push({
          outputId: outId,
          filename,
          mimeType: 'application/pdf',
          sizeBytes: partBlob.size,
          sequenceOrder: i + 1,
          isArchive: false,
        });
      }
    } else {
      const partDoc = await PDFDocument.create();
      const copied = await partDoc.copyPages(
        srcDoc,
        pagesToExtract.map((p) => p - 1),
      );
      for (const page of copied) partDoc.addPage(page);
      const partBytes = await partDoc.save();
      const partBlob = new Blob([new Uint8Array(partBytes)], {type: 'application/pdf'});
      const outId = `out_${jobId}_1`;
      const filename = `${baseName}-extracted-pages.pdf`;
      localOutputBlobs.set(outId, {blob: partBlob, filename});
      outputs.push({
        outputId: outId,
        filename,
        mimeType: 'application/pdf',
        sizeBytes: partBlob.size,
        sequenceOrder: 1,
        isArchive: false,
      });
    }

    return {
      localOutputBlobs,
      job: {
        jobId,
        toolId: tool.toolId,
        status: 'completed',
        stage: 'Completed locally in browser (Zero Upload)',
        progress: 100,
        createdAt,
        expiresAt,
        originalTotalBytes: file.size,
        inputSummary: [
          {
            uploadId: 'local_in_1',
            filename: file.name,
            mimeType: 'application/pdf',
            sizeBytes: file.size,
            sequenceOrder: 1,
          },
        ],
        outputs,
      },
    };
  }

  // Base64 Encode/Decode Local Path
  if (tool.toolId === 'image-base64') {
    onStage?.('Processing Base64 locally in browser', 50);
    const mode = settings.base64Mode || 'encode';
    if (mode === 'decode' || file.name.toLowerCase().endsWith('.txt')) {
      const rawText = (await file.text()).trim();
      const cleaned = rawText.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '');
      const binary = atob(cleaned);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const pngBlob = new Blob([bytes], {type: 'image/png'});
      const outId = `out_${jobId}_1`;
      const filename = `${baseName}-decoded.png`;
      localOutputBlobs.set(outId, {blob: pngBlob, filename});

      return {
        localOutputBlobs,
        job: {
          jobId,
          toolId: tool.toolId,
          status: 'completed',
          stage: 'Completed locally (Zero Upload)',
          progress: 100,
          createdAt,
          expiresAt,
          originalTotalBytes: file.size,
          inputSummary: [{uploadId: 'local_in', filename: file.name, mimeType: file.type, sizeBytes: file.size, sequenceOrder: 1}],
          outputs: [{outputId: outId, filename, mimeType: 'image/png', sizeBytes: pngBlob.size, sequenceOrder: 1, isArchive: false}],
          extractedText: `Decoded ${pngBlob.size} bytes locally in browser (zero bytes uploaded).`,
        },
      };
    }

    const arrayBuf = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const dataUri = `data:${file.type || 'image/png'};base64,${btoa(binary)}`;
    const txtBlob = new Blob([dataUri], {type: 'text/plain;charset=utf-8'});
    const outId = `out_${jobId}_1`;
    const filename = `${baseName}-base64.txt`;
    localOutputBlobs.set(outId, {blob: txtBlob, filename});

    return {
      localOutputBlobs,
      job: {
        jobId,
        toolId: tool.toolId,
        status: 'completed',
        stage: 'Completed locally (Zero Upload)',
        progress: 100,
        createdAt,
        expiresAt,
        originalTotalBytes: file.size,
        inputSummary: [{uploadId: 'local_in', filename: file.name, mimeType: file.type, sizeBytes: file.size, sequenceOrder: 1}],
        outputs: [{outputId: outId, filename, mimeType: 'text/plain', sizeBytes: txtBlob.size, sequenceOrder: 1, isArchive: false}],
        extractedText: dataUri,
      },
    };
  }

  onStage?.('Decoding image locally in browser', 25);
  const {img, objectUrl} = await loadImageElement(file);

  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    if (srcW * srcH > MAX_LOCAL_PIXELS) {
      throw new FileConvertApiError({
        code: 'FILE_TOO_LARGE',
        message: `Image resolution (${srcW}×${srcH}) exceeds the 25 megapixel safety cap.`,
        statusCode: 400,
      });
    }

    onStage?.('Applying transformation on local canvas', 65);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new FileConvertApiError({
        code: 'PROCESSING_FAILED',
        message: 'Browser 2D canvas context is unavailable.',
        statusCode: 400,
      });
    }

    let targetMime = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    let targetExt = targetMime === 'image/png' ? 'png' : targetMime === 'image/webp' ? 'webp' : 'jpg';
    let quality = ((settings.quality ?? 85) as number) / 100;
    let outSuffix = '';

    // Determine geometry
    if (tool.toolId === 'rotate-image') {
      const angle = settings.rotationAngle ?? 90;
      const swap = angle === 90 || angle === 270;
      canvas.width = swap ? srcH : srcW;
      canvas.height = swap ? srcW : srcH;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.drawImage(img, -srcW / 2, -srcH / 2);
      outSuffix = `-rotated-${angle}`;
    } else if (tool.toolId === 'flip-image') {
      canvas.width = srcW;
      canvas.height = srcH;
      const dir = settings.flipDirection || 'horizontal';
      const sx = dir === 'horizontal' || dir === 'both' ? -1 : 1;
      const sy = dir === 'vertical' || dir === 'both' ? -1 : 1;
      ctx.translate(sx === -1 ? srcW : 0, sy === -1 ? srcH : 0);
      ctx.scale(sx, sy);
      ctx.drawImage(img, 0, 0);
      outSuffix = '-flipped';
    } else if (tool.toolId === 'crop-image') {
      const ratioMode = (settings.cropAspectRatio || '1:1').toUpperCase();
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      const ratioMap: Record<string, [number, number]> = {
        '1:1': [1, 1],
        '16:9': [16, 9],
        '4:3': [4, 3],
        '3:2': [3, 2],
      };
      if (ratioMap[ratioMode]) {
        const [rw, rh] = ratioMap[ratioMode];
        const targetRatio = rw / rh;
        const curRatio = srcW / srcH;
        if (curRatio > targetRatio) {
          sh = srcH;
          sw = Math.max(1, Math.floor(srcH * targetRatio));
        } else {
          sw = srcW;
          sh = Math.max(1, Math.floor(srcW / targetRatio));
        }
        sx = Math.floor((srcW - sw) / 2);
        sy = Math.floor((srcH - sh) / 2);
      } else {
        sx = Math.min(srcW - 1, Math.max(0, settings.cropX ?? 0));
        sy = Math.min(srcH - 1, Math.max(0, settings.cropY ?? 0));
        sw = Math.min(srcW - sx, Math.max(1, settings.cropWidth ?? 800));
        sh = Math.min(srcH - sy, Math.max(1, settings.cropHeight ?? 800));
      }
      canvas.width = sw;
      canvas.height = sh;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      outSuffix = '-cropped';
    } else if (tool.toolId === 'image-resizer') {
      const maxW = Math.min(8000, Math.max(1, settings.width ?? 1200));
      const maxH = Math.min(8000, Math.max(1, settings.height ?? 1200));
      const locked = settings.lockAspectRatio !== false;
      if (locked) {
        const scale = Math.min(maxW / srcW, maxH / srcH);
        canvas.width = Math.max(1, Math.round(srcW * scale));
        canvas.height = Math.max(1, Math.round(srcH * scale));
      } else {
        canvas.width = maxW;
        canvas.height = maxH;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      outSuffix = `-${canvas.width}x${canvas.height}`;
    } else {
      canvas.width = srcW;
      canvas.height = srcH;
      if (tool.toolId === 'png-to-jpg' || tool.toolId === 'webp-to-jpg') {
        ctx.fillStyle = settings.backgroundColor || '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
    }

    // Pixel manipulation filters (Grayscale / B&W Threshold / Invert)
    if (tool.toolId === 'image-grayscale' || tool.toolId === 'invert-image') {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      const isInvert = tool.toolId === 'invert-image';
      const isBw = settings.filterMode === 'bw-threshold';
      const thresh = settings.bwThreshold ?? 128;

      for (let i = 0; i < data.length; i += 4) {
        if (isInvert) {
          data[i] = 255 - data[i];
          data[i + 1] = 255 - data[i + 1];
          data[i + 2] = 255 - data[i + 2];
        } else {
          const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
          const val = isBw ? (lum >= thresh ? 255 : 0) : lum;
          data[i] = val;
          data[i + 1] = val;
          data[i + 2] = val;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      outSuffix = isInvert ? '-inverted' : '-grayscale';
    }

    // Format conversions
    if (tool.toolId === 'jpg-to-png' || tool.toolId === 'webp-to-png') {
      targetMime = 'image/png';
      targetExt = 'png';
    } else if (tool.toolId === 'png-to-jpg' || tool.toolId === 'webp-to-jpg') {
      targetMime = 'image/jpeg';
      targetExt = 'jpg';
      quality = 0.9;
    } else if (tool.toolId === 'jpg-to-webp' || tool.toolId === 'png-to-webp') {
      targetMime = 'image/webp';
      targetExt = 'webp';
      quality = ((settings.quality ?? 80) as number) / 100;
    } else if (tool.toolId === 'image-compressor') {
      quality = ((settings.quality ?? 75) as number) / 100;
      outSuffix = '-compressed';
    }

    onStage?.('Encoding output locally', 90);
    const outBlob = await canvasToBlob(canvas, targetMime, quality);
    const filename = `${baseName}${outSuffix}.${targetExt}`;
    const outId = `out_${jobId}_1`;
    localOutputBlobs.set(outId, {blob: outBlob, filename});

    const outputItem: JobOutputItem = {
      outputId: outId,
      filename,
      mimeType: targetMime,
      sizeBytes: outBlob.size,
      sequenceOrder: 1,
      isArchive: false,
      dimensions: {width: canvas.width, height: canvas.height},
    };

    return {
      localOutputBlobs,
      job: {
        jobId,
        toolId: tool.toolId,
        status: 'completed',
        stage: 'Completed locally in browser (Zero Upload)',
        progress: 100,
        createdAt,
        expiresAt,
        originalTotalBytes: file.size,
        inputSummary: [
          {
            uploadId: 'local_in',
            filename: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            sequenceOrder: 1,
          },
        ],
        outputs: [outputItem],
      },
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}