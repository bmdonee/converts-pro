import {execFile} from 'node:child_process';
import path from 'node:path';
import {AppError} from '../api/errors.js';

export interface WorkerPlanLimits {
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  ocrMaxPages: number;
  maxPdfPages: number;
  maxArchiveEntries: number;
  maxArchiveExpandedBytes: number;
  timeoutMs: number;
}

export const DEFAULT_WORKER_LIMITS: WorkerPlanLimits = {
  planId: 'FREE',
  ocrMaxPages: 10,
  maxPdfPages: 50,
  maxArchiveEntries: 50,
  maxArchiveExpandedBytes: 50 * 1024 * 1024,
  timeoutMs: 60_000,
};

export interface WorkerInputFile {
  uploadId: string;
  originalName: string;
  localPath: string;
  detectedMime: string;
  detectedExt: string;
  sizeBytes: number;
  sequenceOrder: number;
}

export interface GeneratedOutputArtifact {
  localPath: string;
  filename: string;
  mimeType: string;
  isArchive: boolean;
  sequenceOrder: number;
  width?: number;
  height?: number;
}

export interface EngineExecutionResult {
  outputs: GeneratedOutputArtifact[];
  extractedText?: string;
}

export function stripExtension(filename: string): string {
  const base = path.basename(filename);
  const idx = base.lastIndexOf('.');
  const raw = idx === -1 ? base : base.slice(0, idx);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
}

export function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export async function safeExecFile(
  binary: string,
  args: string[],
  options: {timeoutMs?: number; maxBufferBytes?: number; env?: NodeJS.ProcessEnv} = {},
): Promise<{stdout: string; stderr: string}> {
  const timeoutMs = options.timeoutMs ?? 45_000;
  const maxBuffer = options.maxBufferBytes ?? 16 * 1024 * 1024;

  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        shell: false,
        timeout: timeoutMs,
        maxBuffer,
        env: {
          ...process.env,
          PATH: `${process.env.PATH || ''}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
          OMP_THREAD_LIMIT: '1',
          ...(options.env || {}),
        },
      },
      (error, stdout, stderr) => {
        if (error) {
          const errText = String(stderr || (error as Error).message || '').trim();
          console.error(`[safeExecFile] ${binary} error:`, errText);

          if ((error as {code?: string}).code === 'ENOENT') {
            reject(
              new AppError(
                'PROCESSING_FAILED',
                `Required system binary "${binary}" is not installed. Run: brew install tesseract poppler`,
                500,
              ),
            );
            return;
          }
          if ((error as {killed?: boolean}).killed) {
            reject(
              new AppError(
                'PROCESSING_FAILED',
                `Processing timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
                400,
              ),
            );
            return;
          }
          reject(
            new AppError(
              'PROCESSING_FAILED',
              `Engine "${binary}" failed: ${errText.slice(0, 180) || 'Unable to process document.'}`,
              400,
            ),
          );
          return;
        }
        resolve({stdout: String(stdout), stderr: String(stderr)});
      },
    );
  });
}