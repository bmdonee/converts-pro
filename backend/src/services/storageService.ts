import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {createReadStream, createWriteStream} from 'node:fs';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {env} from '../config/env.js';

const LOCAL_R2_DIR = path.join(env.JOB_TEMP_DIR, 'local-r2-bucket');

export function isLocalStorageFallback(): boolean {
  const id = (env.R2_ACCOUNT_ID || '').trim();
  const key = (env.R2_ACCESS_KEY_ID || '').trim();
  return (
    !id ||
    !key ||
    id === 'mock_account_id' ||
    id === 'your_cloudflare_account_id' ||
    key === 'mock_access_key' ||
    key === 'your_r2_access_key_id' ||
    env.R2_ENDPOINT.includes('your_cloudflare_account_id') ||
    env.R2_ENDPOINT.includes('mock_account_id')
  );
}

const s3Client = new S3Client({
  region: 'auto',
  endpoint: env.R2_ENDPOINT,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
});

export function generateRandomObjectKey(prefix: 'inputs' | 'outputs'): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const uuid = crypto.randomUUID();
  return `${prefix}/${datePart}/${uuid}`;
}

export function sanitizeDownloadFilename(name: string): string {
  const cleaned = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'converted-file';
}

function resolveLocalObjectPath(objectKey: string): string {
  const normalized = path.normalize(objectKey).replace(/^(\.\.(\/|\\|$))+/, '');
  return path.join(LOCAL_R2_DIR, normalized);
}

export async function generatePresignedPutUrl(params: {
  objectKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadId: string;
}): Promise<{presignedPutUrl: string; requiredHeaders: Record<string, string>}> {
  const requiredHeaders = {'Content-Type': params.mimeType};

  if (isLocalStorageFallback()) {
    const safeLocalMime =
      params.mimeType === 'application/json' ? 'application/octet-stream' : params.mimeType;
    return {
      presignedPutUrl: `/api/v1/uploads/${encodeURIComponent(params.uploadId)}/local-put`,
      requiredHeaders: {'Content-Type': safeLocalMime},
    };
  }

  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: params.objectKey,
    ContentType: params.mimeType,
    ContentLength: params.sizeBytes,
  });

  const presignedPutUrl = await getSignedUrl(s3Client, command, {expiresIn: 600});
  return {presignedPutUrl, requiredHeaders};
}

export async function generatePresignedGetUrl(params: {
  objectKey: string;
  filename: string;
  jobId: string;
  outputId: string;
}): Promise<string> {
  const safeName = sanitizeDownloadFilename(params.filename);

  if (isLocalStorageFallback()) {
    return `/api/v1/jobs/${encodeURIComponent(params.jobId)}/local-download/${encodeURIComponent(params.outputId)}`;
  }

  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: params.objectKey,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
  });

  return getSignedUrl(s3Client, command, {expiresIn: 300});
}

export async function verifyObjectExists(
  objectKey: string,
): Promise<{exists: boolean; sizeBytes: number; etag: string}> {
  if (isLocalStorageFallback()) {
    const filePath = resolveLocalObjectPath(objectKey);
    try {
      const stat = await fs.stat(filePath);
      return {
        exists: true,
        sizeBytes: stat.size,
        etag: `local-${stat.size}-${stat.mtimeMs.toFixed(0)}`,
      };
    } catch {
      return {exists: false, sizeBytes: 0, etag: ''};
    }
  }

  try {
    const res = await s3Client.send(
      new HeadObjectCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: objectKey,
      }),
    );
    return {
      exists: true,
      sizeBytes: Number(res.ContentLength ?? 0),
      etag: (res.ETag || '').replace(/"/g, ''),
    };
  } catch {
    return {exists: false, sizeBytes: 0, etag: ''};
  }
}

export async function saveLocalFallbackUpload(objectKey: string, buffer: Buffer): Promise<string> {
  const filePath = resolveLocalObjectPath(objectKey);
  await fs.mkdir(path.dirname(filePath), {recursive: true});
  await fs.writeFile(filePath, buffer);
  return `local-${buffer.length}`;
}

export async function readLocalFallbackStream(objectKey: string) {
  const filePath = resolveLocalObjectPath(objectKey);
  return createReadStream(filePath);
}

export async function downloadObjectToFile(objectKey: string, destinationPath: string): Promise<void> {
  await fs.mkdir(path.dirname(destinationPath), {recursive: true});

  if (isLocalStorageFallback()) {
    const srcPath = resolveLocalObjectPath(objectKey);
    await fs.copyFile(srcPath, destinationPath);
    return;
  }

  const res = await s3Client.send(
    new GetObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: objectKey,
    }),
  );

  if (!res.Body) {
    throw new Error('Empty body returned from R2 GetObject');
  }

  await pipeline(res.Body as Readable, createWriteStream(destinationPath));
}

export async function uploadFileToObject(params: {
  sourcePath: string;
  objectKey: string;
  mimeType: string;
}): Promise<{sizeBytes: number; etag: string}> {
  const stat = await fs.stat(params.sourcePath);

  if (isLocalStorageFallback()) {
    const destPath = resolveLocalObjectPath(params.objectKey);
    await fs.mkdir(path.dirname(destPath), {recursive: true});
    await fs.copyFile(params.sourcePath, destPath);
    return {sizeBytes: stat.size, etag: `local-${stat.size}`};
  }

  const fileStream = createReadStream(params.sourcePath);
  const res = await s3Client.send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: params.objectKey,
      Body: fileStream,
      ContentType: params.mimeType,
      ContentLength: stat.size,
    }),
  );

  return {
    sizeBytes: stat.size,
    etag: (res.ETag || '').replace(/"/g, ''),
  };
}

export async function deleteObjectsBatch(objectKeys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(objectKeys.filter(Boolean)));
  if (uniqueKeys.length === 0) return;

  if (isLocalStorageFallback()) {
    await Promise.all(
      uniqueKeys.map(async (key) => {
        try {
          await fs.rm(resolveLocalObjectPath(key), {force: true});
        } catch {
          // Ignore already removed files
        }
      }),
    );
    return;
  }

  for (let i = 0; i < uniqueKeys.length; i += 500) {
    const chunk = uniqueKeys.slice(i, i + 500);
    await s3Client.send(
      new DeleteObjectsCommand({
        Bucket: env.R2_BUCKET_NAME,
        Delete: {
          Objects: chunk.map((Key) => ({Key})),
          Quiet: true,
        },
      }),
    );
  }
}