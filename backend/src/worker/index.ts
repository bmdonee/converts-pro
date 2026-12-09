import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {asc, eq} from 'drizzle-orm';
import {env} from '../config/env.js';
import {getActiveToolSpec} from '../config/tools.js';
import {db} from '../db/index.js';
import {initializeDatabaseAndSeed} from '../db/init.js';
import {guestSessions, jobInputs, jobOutputs, jobs, uploads, users} from '../db/schema.js';
import {getPlanEntitlementProfile, type PlanTierId} from '../services/entitlementService.js';
import type {WorkerPlanLimits} from '../engines/types.js';
import {AppError} from '../api/errors.js';
import {verifyFileMagicBytes} from '../services/fileValidator.js';
import {CONVERSION_QUEUE_NAME, getQueueBoss} from '../services/queueService.js';
import {
  downloadObjectToFile,
  generateRandomObjectKey,
  uploadFileToObject,
} from '../services/storageService.js';
import {incrementActorUsage} from '../services/usageService.js';
import {runImageEngine} from '../engines/imageEngine.js';
import {runPdfEngine} from '../engines/pdfEngine.js';
import {runDocumentEngine} from '../engines/documentEngine.js';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
import {runDataEngine} from '../engines/dataEngine.js';
import {runArchiveAndPrivacyEngine} from '../engines/archiveEngine.js';
import {runEbookEngine} from '../engines/ebookEngine.js';
import {runOcrEngine} from '../engines/ocrEngine.js';
import type {GeneratedOutputArtifact, WorkerInputFile} from '../engines/types.js';
import {startCleanupScheduler} from './cleanupScheduler.js';

const DATA_ENGINE_TOOLS = new Set([
  'xlsx-to-csv',
  'json-to-csv',
  'json-to-xlsx',
  'csv-to-json',
  'markdown-to-html',
]);

const ARCHIVE_AND_PRIVACY_TOOLS = new Set([
  'create-zip',
  'extract-zip',
  'extract-tar-gz',
  'privacy-scrub',
]);

const EBOOK_ENGINE_TOOLS = new Set([
  'epub-to-pdf',
  'epub-to-txt',
]);

/**
 * Output Integrity Verification Gate (Section 5 & Section 12 of Master Plan):
 * Verifies that every generated output exists, is non-empty, and can be reopened/parsed
 * before the worker marks the job as completed.
 */
async function verifyOutputArtifactIntegrity(
  artifact: GeneratedOutputArtifact,
  toolId: string,
): Promise<void> {
  const stat = await fs.stat(artifact.localPath).catch(() => null);
  if (!stat || stat.size <= 0) {
    throw new AppError(
      'PROCESSING_FAILED',
      `Generated output file "${artifact.filename}" is empty (0 bytes).`,
      500,
    );
  }

  if (
    artifact.mimeType === 'image/jpeg' ||
    artifact.mimeType === 'image/png' ||
    artifact.mimeType === 'image/webp' ||
    artifact.mimeType === 'image/avif'
  ) {
    const meta = await sharp(artifact.localPath).metadata();
    if (!meta.width || !meta.height) {
      throw new AppError('PROCESSING_FAILED', 'Output image failed post-conversion readability check.', 500);
    }
    artifact.width = meta.width;
    artifact.height = meta.height;
  } else if (artifact.mimeType === 'application/pdf') {
    const buf = await fs.readFile(artifact.localPath);
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new AppError('PROCESSING_FAILED', 'Generated PDF output is missing a valid %PDF- header.', 500);
    }
    if (toolId !== 'protect-pdf') {
      const doc = await PDFDocument.load(buf, {ignoreEncryption: true});
      if (doc.getPageCount() < 1) {
        throw new AppError('PROCESSING_FAILED', 'Generated PDF output contains 0 pages.', 500);
      }
    }
  }
}


async function updateJobStage(jobId: string, stage: string, progress: number | null) {
  await db
    .update(jobs)
    .set({
      status: 'processing',
      stage,
      progress,
      updatedAt: new Date(),
    })
    .where(eq(jobs.id, jobId));
}

export async function processJobById(jobId: string): Promise<void> {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  if (!job || job.status === 'cancelled' || job.status === 'expired' || job.deletedAt) {
    return;
  }

  if (job.expiresAt.getTime() <= Date.now()) {
    await db
      .update(jobs)
      .set({status: 'expired', stage: 'Expired', updatedAt: new Date()})
      .where(eq(jobs.id, job.id));
    return;
  }

  const tool = getActiveToolSpec(job.toolId);
  if (!tool) {
    throw new AppError('UNSUPPORTED_FORMAT', `Tool "${job.toolId}" is disabled.`, 400);
  }

  const startTimeMs = Date.now();
  const workDir = path.join(env.JOB_TEMP_DIR, 'jobs', job.id);
  await fs.mkdir(workDir, {recursive: true});

  try {
    await updateJobStage(job.id, 'Validating signature', 20);

    const inputRecords = await db
      .select({
        uploadId: uploads.id,
        objectKey: uploads.objectKey,
        originalName: uploads.originalName,
        sizeBytes: uploads.sizeBytes,
        sequenceOrder: jobInputs.sequenceOrder,
      })
      .from(jobInputs)
      .innerJoin(uploads, eq(jobInputs.uploadId, uploads.id))
      .where(eq(jobInputs.jobId, job.id))
      .orderBy(asc(jobInputs.sequenceOrder));

    if (inputRecords.length === 0) {
      throw new AppError('JOB_NOT_FOUND', 'No input files found for job.', 400);
    }

    const workerInputs: WorkerInputFile[] = [];

    for (let i = 0; i < inputRecords.length; i++) {
      const rec = inputRecords[i];
      const localInputPath = path.join(workDir, `input_${rec.sequenceOrder}`);
      await downloadObjectToFile(rec.objectKey, localInputPath);

      const sig = await verifyFileMagicBytes(localInputPath, tool.allowedMimes);
      await db
        .update(uploads)
        .set({actualMime: sig.mime})
        .where(eq(uploads.id, rec.uploadId));

      workerInputs.push({
        uploadId: rec.uploadId,
        originalName: rec.originalName,
        localPath: localInputPath,
        detectedMime: sig.mime,
        detectedExt: sig.ext,
        sizeBytes: rec.sizeBytes,
        sequenceOrder: rec.sequenceOrder,
      });
    }

    const processingStageLabel = tool.isOcr ? 'Running OCR' : 'Converting';
    await updateJobStage(job.id, processingStageLabel, 55);

    // Resolve the job owner's plan limits (Guest vs. FREE / STARTER / PRO / BUSINESS / Admin)
    let ownerPlanId: PlanTierId = 'FREE';
    let ownerActorType: 'guest' | 'user' = 'guest';
    if (job.ownerUserId) {
      ownerActorType = 'user';
      const [u] = await db
        .select({planId: users.planId, role: users.role})
        .from(users)
        .where(eq(users.id, job.ownerUserId))
        .limit(1);
      if (u) {
        if (u.role === 'super_admin' || u.role === 'admin') {
          ownerPlanId = 'BUSINESS';
        } else if (['FREE', 'STARTER', 'PRO', 'BUSINESS'].includes(u.planId)) {
          ownerPlanId = u.planId as PlanTierId;
        }
      }
    }
    const planProfile = await getPlanEntitlementProfile(ownerPlanId, ownerActorType);
    const limits: WorkerPlanLimits = {
      planId: ownerPlanId,
      ocrMaxPages: planProfile.ocrMaxPages,
      maxPdfPages: planProfile.maxPdfPages,
      maxArchiveEntries:
        ownerPlanId === 'BUSINESS'
          ? 500
          : ownerPlanId === 'PRO'
            ? 250
            : ownerPlanId === 'STARTER'
              ? 100
              : ownerActorType === 'user'
                ? 50
                : 30,
      maxArchiveExpandedBytes: planProfile.maxBatchTotalBytes,
      timeoutMs:
        ownerPlanId === 'BUSINESS'
          ? 300_000
          : ownerPlanId === 'PRO'
            ? 180_000
            : ownerPlanId === 'STARTER'
              ? 90_000
              : 60_000,
    };

    const settings = (job.settings ?? {}) as Record<string, unknown>;
    const engineResult = EBOOK_ENGINE_TOOLS.has(tool.toolId)
      ? await runEbookEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir})
      : ARCHIVE_AND_PRIVACY_TOOLS.has(tool.toolId)
        ? await runArchiveAndPrivacyEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir, limits})
        : DATA_ENGINE_TOOLS.has(tool.toolId)
          ? await runDataEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir})
          : tool.category === 'images'
            ? await runImageEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir, limits})
            : tool.category === 'pdf'
              ? await runPdfEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir, limits})
              : tool.category === 'documents' && tool.toolId !== 'pdf-to-docx'
                ? await runDocumentEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir, limits})
                : await runOcrEngine({toolId: tool.toolId, inputs: workerInputs, settings, workDir, limits});

    await updateJobStage(job.id, 'Verifying & packaging output', 85);

    for (const artifact of engineResult.outputs) {
      await verifyOutputArtifactIntegrity(artifact, tool.toolId);
      const objectKey = generateRandomObjectKey('outputs');
      const uploaded = await uploadFileToObject({
        sourcePath: artifact.localPath,
        objectKey,
        mimeType: artifact.mimeType,
      });

      // Also create an uploads record for non-archive outputs so "Continue with this file" tool chaining works!
      let linkedUploadId: string | null = null;
      if (!artifact.isArchive) {
        const [chainedUpload] = await db
          .insert(uploads)
          .values({
            ownerUserId: job.ownerUserId,
            guestSessionId: job.guestSessionId,
            toolId: job.toolId,
            objectKey,
            originalName: artifact.filename,
            declaredMime: artifact.mimeType,
            actualMime: artifact.mimeType,
            sizeBytes: uploaded.sizeBytes,
            etag: uploaded.etag,
            status: 'uploaded',
            expiresAt: job.expiresAt,
          })
          .returning({id: uploads.id});
        linkedUploadId = chainedUpload.id;
      }

      await db.insert(jobOutputs).values({
        jobId: job.id,
        uploadId: linkedUploadId,
        objectKey,
        filename: artifact.filename,
        mimeType: artifact.mimeType,
        sizeBytes: uploaded.sizeBytes,
        sequenceOrder: artifact.sequenceOrder,
        isArchive: artifact.isArchive,
        width: artifact.width ?? null,
        height: artifact.height ?? null,
        expiresAt: job.expiresAt,
      });
    }

    await db
      .update(jobs)
      .set({
        status: 'completed',
        stage: 'Completed',
        progress: 100,
        processingDurationMs: Math.max(1, Date.now() - startTimeMs),
        extractedText: engineResult.extractedText ?? null,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, job.id));

    // Increment daily usage counters atomically upon successful completion
    const ownerKey = job.ownerUserId ? `user:${job.ownerUserId}` : `guest:${job.guestSessionId}`;
    let ipHash = 'worker';
    if (job.guestSessionId) {
      const [gs] = await db
        .select({ipHash: guestSessions.ipHash})
        .from(guestSessions)
        .where(eq(guestSessions.id, job.guestSessionId))
        .limit(1);
      if (gs) ipHash = gs.ipHash;
    }
    await incrementActorUsage({ownerKey, ipHash, jobId: job.id}, job.originalTotalBytes);
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'PROCESSING_FAILED';
    const message =
      err instanceof AppError
        ? err.message
        : 'The worker encountered an unexpected error while processing this file.';

    await db
      .update(jobs)
      .set({
        status: 'failed',
        stage: 'Failed',
        errorCode: code,
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, job.id));

    // Record refunded/released ledger entry so failed jobs never charge user quota
    const ownerKey = job.ownerUserId ? `user:${job.ownerUserId}` : `guest:${job.guestSessionId}`;
    await import('../services/usageService.js')
      .then((m) =>
        m.recordRefundedJobLedger({
          jobId: job.id,
          ownerKey,
          ipHash: 'worker',
          bytesReserved: job.originalTotalBytes,
        }),
      )
      .catch(() => {});
  } finally {
    await fs.rm(workDir, {recursive: true, force: true}).catch(() => {});
  }
}

async function startWorker() {
  await initializeDatabaseAndSeed();

  // Wipe any leftover temporary job directories from prior crashes
  const jobsTempRoot = path.join(env.JOB_TEMP_DIR, 'jobs');
  await fs.rm(jobsTempRoot, {recursive: true, force: true}).catch(() => {});
  await fs.mkdir(jobsTempRoot, {recursive: true});

  const boss = await getQueueBoss();
  await boss.work<{jobId: string}>(
    CONVERSION_QUEUE_NAME,
    {batchSize: 1},
    async (queuedJobs) => {
      for (const qJob of queuedJobs) {
        if (qJob.data?.jobId) {
          await processJobById(qJob.data.jobId);
        }
      }
    },
  );

  startCleanupScheduler(60_000);

  console.log(
    JSON.stringify({
      msg: 'FileConvert worker started & listening for pg-boss jobs',
      queue: CONVERSION_QUEUE_NAME,
      concurrency: env.WORKER_CONCURRENCY,
      timestamp: new Date().toISOString(),
    }),
  );

  // Also drain any jobs that were queued before the worker booted
  const pendingJobs = await db
    .select({id: jobs.id})
    .from(jobs)
    .where(eq(jobs.status, 'queued'));
  for (const pj of pendingJobs) {
    await processJobById(pj.id);
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  (import.meta.url === pathToFileURL(process.argv[1]).href ||
    process.argv[1].endsWith('worker/index.ts') ||
    process.argv[1].endsWith('worker/index.js'));

if (isMainModule) {
  startWorker().catch((err) => {
    console.error('Failed to start FileConvert worker:', err);
    process.exit(1);
  });
}