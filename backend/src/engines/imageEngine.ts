import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {AppError} from '../api/errors.js';
import {createZipArchive} from './pdfEngine.js';
import {
  clampNumber,
  DEFAULT_WORKER_LIMITS,
  stripExtension,
  type EngineExecutionResult,
  type GeneratedOutputArtifact,
  type WorkerInputFile,
  type WorkerPlanLimits,
} from './types.js';

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Packs an array of PNG buffers (e.g. 16x16, 32x32, 48x48) into a standard Windows/Browser .ICO binary container.
 */
function buildIcoFromPngBuffers(frames: Array<{size: number; pngBuffer: Buffer}>): Buffer {
  const count = frames.length;
  const headerSize = 6 + count * 16;
  const totalSize = headerSize + frames.reduce((sum, f) => sum + f.pngBuffer.length, 0);
  const ico = Buffer.alloc(totalSize);

  ico.writeUInt16LE(0, 0); // Reserved
  ico.writeUInt16LE(1, 2); // Type 1 = ICO
  ico.writeUInt16LE(count, 4); // Image count

  let dataOffset = headerSize;
  frames.forEach((frame, idx) => {
    const entryOffset = 6 + idx * 16;
    const dim = frame.size >= 256 ? 0 : frame.size;
    ico.writeUInt8(dim, entryOffset); // Width
    ico.writeUInt8(dim, entryOffset + 1); // Height
    ico.writeUInt8(0, entryOffset + 2); // Color palette
    ico.writeUInt8(0, entryOffset + 3); // Reserved
    ico.writeUInt16LE(1, entryOffset + 4); // Color planes
    ico.writeUInt16LE(32, entryOffset + 6); // Bits per pixel
    ico.writeUInt32LE(frame.pngBuffer.length, entryOffset + 8); // Size of PNG data
    ico.writeUInt32LE(dataOffset, entryOffset + 12); // Offset of PNG data

    frame.pngBuffer.copy(ico, dataOffset);
    dataOffset += frame.pngBuffer.length;
  });

  return ico;
}

const MAX_INPUT_PIXELS = 25_000_000; // 25 Megapixels bomb protection
const MAX_OUTPUT_DIMENSION = 8000;

function createSafeSharp(inputPath: string) {
  return sharp(inputPath, {
    limitInputPixels: MAX_INPUT_PIXELS,
    sequentialRead: true,
    failOn: 'error',
  });
}

function normalizeHexColor(input: unknown): string {
  if (typeof input === 'string' && /^#[0-9A-Fa-f]{6}$/.test(input.trim())) {
    return input.trim();
  }
  return '#FFFFFF';
}

export async function runImageEngine(params: {
  toolId: string;
  inputs: WorkerInputFile[];
  settings: Record<string, unknown>;
  workDir: string;
  limits?: WorkerPlanLimits;
}): Promise<EngineExecutionResult> {
  const {toolId, inputs, settings, workDir, limits = DEFAULT_WORKER_LIMITS} = params;
  const input = inputs[0];
  if (!input) {
    throw new AppError('UNSUPPORTED_FORMAT', 'No input image provided.', 400);
  }

  const baseName = stripExtension(input.originalName);
  const stripMetadata = settings.stripMetadata !== false;

  let pipeline = createSafeSharp(input.localPath).rotate(); // Auto-orient based on EXIF
  if (!stripMetadata) {
    pipeline = pipeline.keepExif();
  }

  let outputFilename = `${baseName}-converted.jpg`;
  let outputMime = 'image/jpeg';

  switch (toolId) {
    case 'jpg-to-png': {
      outputFilename = `${baseName}.png`;
      outputMime = 'image/png';
      pipeline = pipeline.png({compressionLevel: 8});
      break;
    }

    case 'png-to-jpg': {
      const bg = normalizeHexColor(settings.backgroundColor);
      outputFilename = `${baseName}.jpg`;
      outputMime = 'image/jpeg';
      pipeline = pipeline.flatten({background: bg}).jpeg({quality: 90, mozjpeg: true});
      break;
    }

    case 'webp-to-jpg': {
      outputFilename = `${baseName}.jpg`;
      outputMime = 'image/jpeg';
      pipeline = pipeline.flatten({background: '#FFFFFF'}).jpeg({quality: 90, mozjpeg: true});
      break;
    }

    case 'jpg-to-webp': {
      const quality = clampNumber(settings.quality, 10, 100, 80);
      outputFilename = `${baseName}.webp`;
      outputMime = 'image/webp';
      pipeline = pipeline.webp({quality});
      break;
    }

    case 'image-compressor': {
      const quality = clampNumber(settings.quality, 10, 95, 75);
      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-compressed.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({
          quality,
          compressionLevel: 9,
          palette: true,
        });
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-compressed.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality});
      } else {
        outputFilename = `${baseName}-compressed.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality, mozjpeg: true});
      }
      break;
    }

    case 'image-resizer': {
      const width = clampNumber(settings.width, 1, MAX_OUTPUT_DIMENSION, 1200);
      const height = clampNumber(settings.height, 1, MAX_OUTPUT_DIMENSION, 1200);
      const locked = settings.lockAspectRatio !== false;
      const requestedFit = String(settings.fit || 'inside');
      const fit: 'inside' | 'cover' | 'contain' | 'fill' = locked
        ? requestedFit === 'cover' || requestedFit === 'contain'
          ? requestedFit
          : 'inside'
        : 'fill';

      pipeline = pipeline.resize({
        width,
        height,
        fit,
        background: '#FFFFFF',
      });

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-${width}x${height}.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-${width}x${height}.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 85});
      } else {
        outputFilename = `${baseName}-${width}x${height}.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'png-to-webp': {
      const quality = clampNumber(settings.quality, 10, 100, 82);
      outputFilename = `${baseName}.webp`;
      outputMime = 'image/webp';
      pipeline = pipeline.webp({quality, alphaQuality: 95});
      break;
    }

    case 'webp-to-png': {
      outputFilename = `${baseName}.png`;
      outputMime = 'image/png';
      pipeline = pipeline.png({compressionLevel: 8});
      break;
    }

    case 'heic-to-jpg': {
      const quality = clampNumber(settings.quality, 10, 100, 90);
      outputFilename = `${baseName}.jpg`;
      outputMime = 'image/jpeg';
      pipeline = pipeline.flatten({background: '#FFFFFF'}).jpeg({quality, mozjpeg: true});
      break;
    }

    case 'crop-image': {
      const orientedBuffer = await createSafeSharp(input.localPath).rotate().toBuffer();
      const meta = await sharp(orientedBuffer).metadata();
      const imgW = meta.width || 100;
      const imgH = meta.height || 100;

      const ratioMode = String(settings.cropAspectRatio || '1:1').toUpperCase();
      let left = 0;
      let top = 0;
      let width = imgW;
      let height = imgH;

      const ratioMap: Record<string, [number, number]> = {
        '1:1': [1, 1],
        '16:9': [16, 9],
        '4:3': [4, 3],
        '3:2': [3, 2],
      };

      if (ratioMap[ratioMode]) {
        const [rw, rh] = ratioMap[ratioMode];
        const targetRatio = rw / rh;
        const currentRatio = imgW / imgH;
        if (currentRatio > targetRatio) {
          height = imgH;
          width = Math.max(1, Math.floor(imgH * targetRatio));
        } else {
          width = imgW;
          height = Math.max(1, Math.floor(imgW / targetRatio));
        }
        left = Math.max(0, Math.floor((imgW - width) / 2));
        top = Math.max(0, Math.floor((imgH - height) / 2));
      } else {
        left = clampNumber(settings.cropX, 0, Math.max(0, imgW - 1), 0);
        top = clampNumber(settings.cropY, 0, Math.max(0, imgH - 1), 0);
        width = clampNumber(settings.cropWidth, 1, imgW - left, Math.min(800, imgW - left));
        height = clampNumber(settings.cropHeight, 1, imgH - top, Math.min(800, imgH - top));
      }

      pipeline = sharp(orientedBuffer).extract({left, top, width, height});
      if (!stripMetadata) pipeline = pipeline.keepExif();

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-cropped.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-cropped.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-cropped.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'rotate-image': {
      const rawAngle = Number(settings.rotationAngle);
      const angle = rawAngle === 180 || rawAngle === 270 ? rawAngle : 90;
      pipeline = pipeline.rotate(angle);

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-rotated-${angle}.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-rotated-${angle}.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-rotated-${angle}.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'flip-image': {
      const dir = String(settings.flipDirection || 'horizontal').toLowerCase();
      if (dir === 'vertical') {
        pipeline = pipeline.flip();
      } else if (dir === 'both') {
        pipeline = pipeline.flip().flop();
      } else {
        pipeline = pipeline.flop();
      }

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-flipped.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-flipped.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-flipped.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'watermark-image': {
      const orientedBuffer = await createSafeSharp(input.localPath).rotate().toBuffer();
      const meta = await sharp(orientedBuffer).metadata();
      const imgW = meta.width || 800;
      const imgH = meta.height || 600;

      const rawText = String(settings.watermarkText || 'CONFIDENTIAL').trim().slice(0, 60) || 'CONFIDENTIAL';
      const safeText = escapeXml(rawText);
      const opacityPct = clampNumber(settings.watermarkOpacity, 10, 90, 45);
      const alpha = (opacityPct / 100).toFixed(2);
      const pos = String(settings.watermarkPosition || 'bottom-right');
      const fontSize = Math.max(16, Math.min(120, Math.round(imgW * 0.045)));
      const pad = Math.max(16, Math.round(fontSize * 0.8));

      let svgContent = '';
      if (pos === 'center') {
        svgContent = `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">
          <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-weight="bold" font-size="${fontSize}" fill="rgba(255,255,255,${alpha})" stroke="rgba(15,23,42,${alpha})" stroke-width="1.5">${safeText}</text>
        </svg>`;
      } else if (pos === 'top-right') {
        svgContent = `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">
          <text x="${imgW - pad}" y="${pad + fontSize}" text-anchor="end" font-family="sans-serif" font-weight="bold" font-size="${fontSize}" fill="rgba(255,255,255,${alpha})" stroke="rgba(15,23,42,${alpha})" stroke-width="1.5">${safeText}</text>
        </svg>`;
      } else if (pos === 'tiled') {
        const tileW = Math.max(180, fontSize * 7);
        const tileH = Math.max(120, fontSize * 4);
        svgContent = `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="wm" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
              <text x="20" y="${Math.round(tileH / 2)}" font-family="sans-serif" font-weight="bold" font-size="${Math.round(fontSize * 0.8)}" fill="rgba(255,255,255,${alpha})" stroke="rgba(15,23,42,${alpha})" stroke-width="1">${safeText}</text>
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#wm)" />
        </svg>`;
      } else {
        svgContent = `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">
          <text x="${imgW - pad}" y="${imgH - pad}" text-anchor="end" font-family="sans-serif" font-weight="bold" font-size="${fontSize}" fill="rgba(255,255,255,${alpha})" stroke="rgba(15,23,42,${alpha})" stroke-width="1.5">${safeText}</text>
        </svg>`;
      }

      pipeline = sharp(orientedBuffer).composite([{input: Buffer.from(svgContent), top: 0, left: 0}]);
      if (!stripMetadata) pipeline = pipeline.keepExif();

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-watermarked.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-watermarked.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-watermarked.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'image-metadata': {
      const meta = await createSafeSharp(input.localPath).metadata();
      const reportLines = [
        '=== IMAGE METADATA & PRIVACY REPORT ===',
        `Filename: ${input.originalName}`,
        `Detected Format: ${(meta.format || 'unknown').toUpperCase()} (${input.detectedMime})`,
        `Dimensions: ${meta.width || 0} x ${meta.height || 0} px`,
        `Color Space: ${meta.space || 'unknown'} (${meta.channels || 0} channels)`,
        `Bit Depth: ${meta.depth || 'unknown'}`,
        `Resolution Density (DPI): ${meta.density || 72}`,
        `Alpha Transparency: ${meta.hasAlpha ? 'Yes' : 'No'}`,
        `EXIF Orientation Tag: ${meta.orientation ?? 'None (1)'}`,
        `Embedded EXIF Buffer Present: ${meta.exif ? `Yes (${meta.exif.length} bytes)` : 'No'}`,
        `Embedded ICC Color Profile: ${meta.icc ? `Yes (${meta.icc.length} bytes)` : 'No'}`,
        `Embedded XMP Metadata Present: ${meta.xmp ? `Yes (${meta.xmp.length} bytes)` : 'No'}`,
        '',
        'Action Applied: Normalized visual orientation and stripped all private EXIF, GPS, XMP, and comment blocks from the downloadable output image.',
      ];
      const reportText = reportLines.join('\n');

      let cleanPipe = createSafeSharp(input.localPath).rotate();
      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-scrubbed.png`;
        outputMime = 'image/png';
        cleanPipe = cleanPipe.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-scrubbed.webp`;
        outputMime = 'image/webp';
        cleanPipe = cleanPipe.webp({quality: 90});
      } else {
        outputFilename = `${baseName}-scrubbed.jpg`;
        outputMime = 'image/jpeg';
        cleanPipe = cleanPipe.jpeg({quality: 92, mozjpeg: true});
      }

      const outPath = path.join(workDir, outputFilename);
      const outInfo = await cleanPipe.toFile(outPath);

      return {
        extractedText: reportText,
        outputs: [
          {
            localPath: outPath,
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

    case 'image-base64': {
      const mode = String(settings.base64Mode || 'encode').toLowerCase();
      if (mode === 'decode' || input.detectedMime === 'text/plain') {
        const rawText = (await fs.readFile(input.localPath, 'utf8')).trim();
        const cleanedB64 = rawText.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '');
        const imgBuffer = Buffer.from(cleanedB64, 'base64');
        if (imgBuffer.length === 0) {
          throw new AppError('INVALID_FILE_SIGNATURE', 'Base64 text did not decode into valid image bytes.', 400);
        }
        const outFile = `${baseName}-decoded.png`;
        const outPath = path.join(workDir, outFile);
        const info = await sharp(imgBuffer, {limitInputPixels: MAX_INPUT_PIXELS})
          .rotate()
          .png()
          .toFile(outPath);

        return {
          extractedText: `Decoded ${imgBuffer.length} bytes into ${info.width}x${info.height} PNG image.`,
          outputs: [
            {
              localPath: outPath,
              filename: outFile,
              mimeType: 'image/png',
              isArchive: false,
              sequenceOrder: 1,
              width: info.width,
              height: info.height,
            },
          ],
        };
      }

      // Encode image -> Base64 Data URI
      const imgBuffer = await createSafeSharp(input.localPath).rotate().toBuffer();
      const dataUri = `data:${input.detectedMime};base64,${imgBuffer.toString('base64')}`;
      const txtFilename = `${baseName}-base64.txt`;
      const txtPath = path.join(workDir, txtFilename);
      await fs.writeFile(txtPath, dataUri, 'utf8');

      return {
        extractedText: dataUri,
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

    case 'favicon-generator': {
      const icoSizes = [16, 32, 48];
      const pngSizes = [16, 32, 48, 64, 180];
      const icoFrames: Array<{size: number; pngBuffer: Buffer}> = [];
      const outputs: GeneratedOutputArtifact[] = [];

      for (let i = 0; i < pngSizes.length; i++) {
        const size = pngSizes[i];
        const pngBuffer = await createSafeSharp(input.localPath)
          .rotate()
          .resize(size, size, {
            fit: 'contain',
            background: {r: 0, g: 0, b: 0, alpha: 0},
          })
          .png({compressionLevel: 9})
          .toBuffer();

        if (icoSizes.includes(size)) {
          icoFrames.push({size, pngBuffer});
        }

        const pngName =
          size === 180 ? 'apple-touch-icon-180x180.png' : `favicon-${size}x${size}.png`;
        const pngPath = path.join(workDir, pngName);
        await fs.writeFile(pngPath, pngBuffer);

        outputs.push({
          localPath: pngPath,
          filename: pngName,
          mimeType: 'image/png',
          isArchive: false,
          sequenceOrder: i + 2,
          width: size,
          height: size,
        });
      }

      const icoBuffer = buildIcoFromPngBuffers(icoFrames);
      const icoPath = path.join(workDir, 'favicon.ico');
      await fs.writeFile(icoPath, icoBuffer);

      const primaryIco: GeneratedOutputArtifact = {
        localPath: icoPath,
        filename: 'favicon.ico',
        mimeType: 'image/x-icon',
        isArchive: false,
        sequenceOrder: 1,
        width: 48,
        height: 48,
      };

      const allFiles = [primaryIco, ...outputs];
      const zipFilename = `${baseName}-favicons.zip`;
      const zipPath = path.join(workDir, zipFilename);
      await createZipArchive(allFiles, zipPath);

      return {
        outputs: [
          ...allFiles,
          {
            localPath: zipPath,
            filename: zipFilename,
            mimeType: 'application/zip',
            isArchive: true,
            sequenceOrder: allFiles.length + 1,
          },
        ],
      };
    }

    case 'avif-to-jpg': {
      const quality = clampNumber(settings.quality, 10, 100, 90);
      outputFilename = `${baseName}.jpg`;
      outputMime = 'image/jpeg';
      pipeline = pipeline.flatten({background: '#FFFFFF'}).jpeg({quality, mozjpeg: true});
      break;
    }

    case 'avif-to-png':
    case 'heic-to-png': {
      outputFilename = `${baseName}.png`;
      outputMime = 'image/png';
      pipeline = pipeline.png({compressionLevel: 8});
      break;
    }

    case 'image-to-avif': {
      const quality = clampNumber(settings.quality, 10, 100, 68);
      outputFilename = `${baseName}.avif`;
      outputMime = 'image/avif';
      pipeline = pipeline.avif({quality, effort: 4});
      break;
    }

    case 'svg-to-png':
    case 'svg-to-jpg': {
      const rawSvg = await fs.readFile(input.localPath, 'utf8');
      if (/<!ENTITY/i.test(rawSvg)) {
        throw new AppError('INVALID_FILE_SIGNATURE', 'SVG files containing XML ENTITY declarations are rejected for security.', 400);
      }
      // Sanitize SVG: strip scripts, event handlers, foreignObject, and external http(s) references
      const sanitizedSvg = rawSvg
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
        .replace(/(href|xlink:href)\s*=\s*["']https?:\/\/[^"']*["']/gi, '');

      const targetW = clampNumber(settings.svgWidth, 64, 4096, 1024);
      let svgPipe = sharp(Buffer.from(sanitizedSvg, 'utf8'), {
        density: 150,
        limitInputPixels: MAX_INPUT_PIXELS,
      }).resize({width: targetW, withoutEnlargement: false});

      if (toolId === 'svg-to-jpg') {
        const bg = normalizeHexColor(settings.backgroundColor);
        outputFilename = `${baseName}-${targetW}w.jpg`;
        outputMime = 'image/jpeg';
        svgPipe = svgPipe.flatten({background: bg}).jpeg({quality: 92, mozjpeg: true});
      } else {
        outputFilename = `${baseName}-${targetW}w.png`;
        outputMime = 'image/png';
        svgPipe = svgPipe.png({compressionLevel: 8});
      }

      const outPath = path.join(workDir, outputFilename);
      const info = await svgPipe.toFile(outPath);
      return {
        outputs: [
          {
            localPath: outPath,
            filename: outputFilename,
            mimeType: outputMime,
            isArchive: false,
            sequenceOrder: 1,
            width: info.width,
            height: info.height,
          },
        ],
      };
    }

    case 'tiff-to-jpg':
    case 'tiff-to-png': {
      const isPng = toolId === 'tiff-to-png';
      const meta = await createSafeSharp(input.localPath).metadata();
      const totalPages = Math.min(limits.ocrMaxPages, Math.max(1, meta.pages || 1));
      const mode = String(settings.tiffPageMode || (isPng ? 'FIRST' : 'ALL')).toUpperCase();
      const pagesToExtract = mode === 'FIRST' ? 1 : totalPages;
      const quality = clampNumber(settings.quality, 10, 100, 90);
      const outputs: GeneratedOutputArtifact[] = [];

      for (let pageIdx = 0; pageIdx < pagesToExtract; pageIdx++) {
        let framePipe = sharp(input.localPath, {
          page: pageIdx,
          limitInputPixels: MAX_INPUT_PIXELS,
        }).rotate();

        const ext = isPng ? 'png' : 'jpg';
        const mime = isPng ? 'image/png' : 'image/jpeg';
        const fname =
          pagesToExtract === 1 ? `${baseName}.${ext}` : `${baseName}-page-${pageIdx + 1}.${ext}`;
        const fpath = path.join(workDir, fname);

        if (isPng) {
          framePipe = framePipe.png({compressionLevel: 8});
        } else {
          framePipe = framePipe.flatten({background: '#FFFFFF'}).jpeg({quality, mozjpeg: true});
        }

        const frameInfo = await framePipe.toFile(fpath);
        outputs.push({
          localPath: fpath,
          filename: fname,
          mimeType: mime,
          isArchive: false,
          sequenceOrder: pageIdx + 1,
          width: frameInfo.width,
          height: frameInfo.height,
        });
      }

      if (outputs.length > 1) {
        const zipName = `${baseName}-tiff-pages.zip`;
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

      return {outputs};
    }

    case 'image-grayscale': {
      const filterMode = String(settings.filterMode || 'grayscale').toLowerCase();
      pipeline = pipeline.grayscale();
      if (filterMode === 'bw-threshold') {
        const thresh = clampNumber(settings.bwThreshold, 1, 254, 128);
        pipeline = pipeline.threshold(thresh);
      }

      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-grayscale.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-grayscale.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-grayscale.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    case 'invert-image': {
      pipeline = pipeline.negate({alpha: false});
      if (input.detectedMime === 'image/png') {
        outputFilename = `${baseName}-inverted.png`;
        outputMime = 'image/png';
        pipeline = pipeline.png({compressionLevel: 8});
      } else if (input.detectedMime === 'image/webp') {
        outputFilename = `${baseName}-inverted.webp`;
        outputMime = 'image/webp';
        pipeline = pipeline.webp({quality: 88});
      } else {
        outputFilename = `${baseName}-inverted.jpg`;
        outputMime = 'image/jpeg';
        pipeline = pipeline.jpeg({quality: 90, mozjpeg: true});
      }
      break;
    }

    default:
      throw new AppError('UNSUPPORTED_FORMAT', `Unsupported image tool: ${toolId}`, 400);
  }

  const outputPath = path.join(workDir, outputFilename);
  const info = await pipeline.toFile(outputPath);

  return {
    outputs: [
      {
        localPath: outputPath,
        filename: outputFilename,
        mimeType: outputMime,
        isArchive: false,
        sequenceOrder: 1,
        width: info.width,
        height: info.height,
      },
    ],
  };
}