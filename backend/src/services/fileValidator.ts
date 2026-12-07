import fs from 'node:fs/promises';
import {fileTypeFromBuffer} from 'file-type';
import {AppError} from '../api/errors.js';

export interface VerifiedFileSignature {
  mime: string;
  ext: string;
}

export async function verifyFileMagicBytes(
  filePath: string,
  allowedMimes: string[],
): Promise<VerifiedFileSignature> {
  const handle = await fs.open(filePath, 'r');
  try {
    const stat = await handle.stat();
    if (stat.size <= 0) {
      throw new AppError('INVALID_FILE_SIGNATURE', 'Uploaded file is empty (0 bytes).', 400);
    }

    const headerLen = Math.min(4100, stat.size);
    const buffer = Buffer.alloc(headerLen);
    await handle.read(buffer, 0, headerLen, 0);

    // Explicit PDF header check (%PDF-)
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      if (!allowedMimes.includes('application/pdf')) {
        throw new AppError(
          'INVALID_FILE_SIGNATURE',
          'File signature is PDF, which is not accepted by this tool.',
          400,
        );
      }
      return {mime: 'application/pdf', ext: '.pdf'};
    }

    const detected = await fileTypeFromBuffer(buffer);
    if (
      (!detected || detected.mime === 'application/xml') &&
      (allowedMimes.includes('text/plain') ||
        allowedMimes.includes('text/html') ||
        allowedMimes.includes('text/csv') ||
        allowedMimes.includes('application/json') ||
        allowedMimes.includes('text/markdown') ||
        allowedMimes.includes('image/svg+xml'))
    ) {
      const hasNullByte = buffer.includes(0x00);
      if (!hasNullByte) {
        const textPreview = buffer.toString('utf8').trim();
        if (allowedMimes.includes('image/svg+xml')) {
          if (!/<svg[\s>]/i.test(textPreview)) {
            throw new AppError('INVALID_FILE_SIGNATURE', 'File does not contain a valid <svg> root element.', 400);
          }
          return {mime: 'image/svg+xml', ext: '.svg'};
        }
        if (allowedMimes.includes('application/json')) return {mime: 'application/json', ext: '.json'};
        if (allowedMimes.includes('text/markdown')) return {mime: 'text/markdown', ext: '.md'};
        if (allowedMimes.includes('text/html')) return {mime: 'text/html', ext: '.html'};
        if (allowedMimes.includes('text/csv')) return {mime: 'text/csv', ext: '.csv'};
        return {mime: 'text/plain', ext: '.txt'};
      }
    }

    if (!detected || !allowedMimes.includes(detected.mime)) {
      throw new AppError(
        'INVALID_FILE_SIGNATURE',
        `File signature (${detected?.mime || 'unknown'}) does not match allowed formats (${allowedMimes.join(', ')}).`,
        400,
      );
    }

    return {
      mime: detected.mime,
      ext: `.${detected.ext}`,
    };
  } finally {
    await handle.close();
  }
}