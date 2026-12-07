import type {FastifyInstance} from 'fastify';
import {and, asc, desc, eq, inArray} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db/index.js';
import {jobInputs, jobOutputs, jobs, uploads} from '../../db/schema.js';
import {BACKEND_TOOLS, getActiveToolSpec} from '../../config/tools.js';
import {requireActor} from '../actor.js';
import {AppError} from '../errors.js';
import {assertQuotaAvailable, getActorUsageSummary, reserveJobUsage} from '../../services/usageService.js';
import {assertToolPlanAccess, getPlanEntitlementProfile} from '../../services/entitlementService.js';
import {
  deleteObjectsBatch,
  generatePresignedGetUrl,
  isLocalStorageFallback,
  readLocalFallbackStream,
  sanitizeDownloadFilename,
} from '../../services/storageService.js';
import {enqueueConversionJob} from '../../services/queueService.js';

const createJobSchema = z.object({
  toolId: z.string().min(1),
  uploadIds: z.array(z.string().uuid()).optional(),
  sourceJobOutputId: z.string().uuid().optional(),
  settings: z.record(z.unknown()).default({}),
  idempotencyKey: z.string().min(4).max(128),
});

export async function registerJobRoutes(app: FastifyInstance): Promise<void> {
  app.get('/v1/usage', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const summary = await getActorUsageSummary(actor);
    return {
      requestId: req.id,
      data: summary,
    };
  });

  app.get('/v1/jobs', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const recent = await db
      .select()
      .from(jobs)
      .where(ownerFilter)
      .orderBy(desc(jobs.createdAt))
      .limit(20);

    const now = Date.now();
    return {
      requestId: req.id,
      data: recent.map((j) => {
        const isExpired = j.expiresAt.getTime() <= now || j.status === 'expired';
        return {
          jobId: j.id,
          toolId: j.toolId,
          toolTitle: BACKEND_TOOLS[j.toolId]?.title || j.toolId,
          status: isExpired && j.status !== 'cancelled' ? 'expired' : j.status,
          createdAt: j.createdAt.toISOString(),
          expiresAt: j.expiresAt.toISOString(),
          originalTotalBytes: j.originalTotalBytes,
          outputCount: isExpired ? 0 : 1,
        };
      }),
    };
  });

  app.post('/v1/jobs', async (req, reply) => {
    const parsed = createJobSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid job creation payload.', 400);
    }

    const tool = getActiveToolSpec(parsed.data.toolId);
    if (!tool) {
      throw new AppError('UNSUPPORTED_FORMAT', `Tool "${parsed.data.toolId}" is not available.`, 400);
    }

    const actor = await requireActor(req, reply);
    const ownerJobFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    // 1. Idempotency check
    const [existingJob] = await db
      .select()
      .from(jobs)
      .where(and(ownerJobFilter, eq(jobs.idempotencyKey, parsed.data.idempotencyKey)))
      .limit(1);

    if (existingJob) {
      return reply.status(202).send({
        requestId: req.id,
        data: {
          jobId: existingJob.id,
          status: existingJob.status,
          stage: existingJob.stage,
          expiresAt: existingJob.expiresAt.toISOString(),
        },
      });
    }

    const toolRule = await assertToolPlanAccess(actor.planId, tool.toolId);
    const planProfile = await getPlanEntitlementProfile(actor.planId, actor.actorType);
    await assertQuotaAvailable(actor, {checkConcurrency: true, requiredUnits: toolRule.unitCost});

    const ownerUploadFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(uploads.ownerUserId, actor.userId)
        : eq(uploads.guestSessionId, actor.guestSessionId!);

    let orderedUploadIds: string[] = [];

    // 2. Resolve either sourceJobOutputId (tool chaining) or ordered uploadIds[]
    if (parsed.data.sourceJobOutputId) {
      const [sourceOutput] = await db
        .select()
        .from(jobOutputs)
        .where(eq(jobOutputs.id, parsed.data.sourceJobOutputId))
        .limit(1);

      if (!sourceOutput || !sourceOutput.uploadId) {
        throw new AppError('JOB_NOT_FOUND', 'Chained source output was not found.', 404);
      }

      if (sourceOutput.expiresAt.getTime() <= Date.now() || sourceOutput.deletedAt) {
        throw new AppError('JOB_EXPIRED', 'Chained source output has expired.', 410);
      }

      orderedUploadIds = [sourceOutput.uploadId];
    } else if (parsed.data.uploadIds && parsed.data.uploadIds.length > 0) {
      orderedUploadIds = parsed.data.uploadIds;
    } else {
      throw new AppError('UNSUPPORTED_FORMAT', 'Provide uploadIds or sourceJobOutputId.', 400);
    }

    if (orderedUploadIds.length < tool.minFiles || orderedUploadIds.length > tool.maxFiles) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `${tool.title} requires between ${tool.minFiles} and ${tool.maxFiles} file(s).`,
        400,
      );
    }

    const foundUploads = await db
      .select()
      .from(uploads)
      .where(and(ownerUploadFilter, inArray(uploads.id, orderedUploadIds)));

    const uploadById = new Map(foundUploads.map((u) => [u.id, u]));
    let originalTotalBytes = 0;

    for (const uid of orderedUploadIds) {
      const u = uploadById.get(uid);
      if (!u || u.status !== 'uploaded' || u.deletedAt) {
        throw new AppError('JOB_NOT_FOUND', `Upload "${uid}" is not ready or was deleted.`, 400);
      }
      if (u.expiresAt.getTime() <= Date.now()) {
        throw new AppError('JOB_EXPIRED', `Upload "${uid}" has expired.`, 410);
      }
      originalTotalBytes += u.sizeBytes;
    }

    if (originalTotalBytes > tool.maxBatchTotalBytes) {
      throw new AppError(
        'FILE_TOO_LARGE',
        `Combined file size exceeds the ${Math.round(tool.maxBatchTotalBytes / (1024 * 1024))} MB batch limit.`,
        400,
      );
    }

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    const createdJob = await db.transaction(async (tx) => {
      const [insertedJob] = await tx
        .insert(jobs)
        .values({
          ownerUserId: actor.userId,
          guestSessionId: actor.guestSessionId,
          toolId: tool.toolId,
          settings: parsed.data.settings,
          status: 'queued',
          stage: 'Queued for worker',
          originalTotalBytes,
          idempotencyKey: parsed.data.idempotencyKey,
          expiresAt,
        })
        .returning();

      for (let idx = 0; idx < orderedUploadIds.length; idx++) {
        await tx.insert(jobInputs).values({
          jobId: insertedJob.id,
          uploadId: orderedUploadIds[idx],
          sequenceOrder: idx + 1,
        });
      }

      return insertedJob;
    });

    await reserveJobUsage({
      jobId: createdJob.id,
      ownerKey: actor.ownerKey,
      ipHash: actor.ipHash,
      unitsReserved: toolRule.unitCost,
      bytesReserved: originalTotalBytes,
    });
    await enqueueConversionJob(createdJob.id, planProfile.priority);

    return reply.status(202).send({
      requestId: req.id,
      data: {
        jobId: createdJob.id,
        status: createdJob.status,
        stage: createdJob.stage,
        expiresAt: createdJob.expiresAt.toISOString(),
      },
    });
  });

  app.get('/v1/jobs/:id', async (req, reply) => {
    const {id} = req.params as {id: string};
    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const [job] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), ownerFilter))
      .limit(1);

    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found.', 404);
    }

    const isExpired = job.expiresAt.getTime() <= Date.now() || job.status === 'expired';
    if (isExpired && job.status !== 'cancelled') {
      return {
        requestId: req.id,
        data: {
          jobId: job.id,
          toolId: job.toolId,
          status: 'expired',
          stage: 'Expired',
          progress: job.progress,
          createdAt: job.createdAt.toISOString(),
          expiresAt: job.expiresAt.toISOString(),
          originalTotalBytes: job.originalTotalBytes,
          inputSummary: [],
          outputs: [],
        },
      };
    }

    const inputsRows = await db
      .select({
        uploadId: uploads.id,
        filename: uploads.originalName,
        mimeType: uploads.declaredMime,
        sizeBytes: uploads.sizeBytes,
        sequenceOrder: jobInputs.sequenceOrder,
      })
      .from(jobInputs)
      .innerJoin(uploads, eq(jobInputs.uploadId, uploads.id))
      .where(eq(jobInputs.jobId, job.id))
      .orderBy(asc(jobInputs.sequenceOrder));

    const outputsRows = await db
      .select()
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, job.id))
      .orderBy(asc(jobOutputs.sequenceOrder));

    const nonArchiveOutputs = outputsRows
      .filter((o) => !o.isArchive)
      .map((o) => ({
        outputId: o.id,
        ...(o.uploadId ? {uploadId: o.uploadId} : {}),
        filename: o.filename,
        mimeType: o.mimeType,
        sizeBytes: o.sizeBytes,
        sequenceOrder: o.sequenceOrder,
        isArchive: false,
        ...(o.width && o.height ? {dimensions: {width: o.width, height: o.height}} : {}),
      }));

    const archiveRow = outputsRows.find((o) => o.isArchive);
    const archiveOutput = archiveRow
      ? {
          outputId: archiveRow.id,
          filename: archiveRow.filename,
          mimeType: archiveRow.mimeType,
          sizeBytes: archiveRow.sizeBytes,
          sequenceOrder: archiveRow.sequenceOrder,
          isArchive: true,
        }
      : undefined;

    return {
      requestId: req.id,
      data: {
        jobId: job.id,
        toolId: job.toolId,
        status: job.status,
        stage: job.stage,
        progress: job.progress,
        createdAt: job.createdAt.toISOString(),
        expiresAt: job.expiresAt.toISOString(),
        originalTotalBytes: job.originalTotalBytes,
        inputSummary: inputsRows,
        outputs: nonArchiveOutputs,
        ...(archiveOutput ? {archiveOutput} : {}),
        ...(typeof job.extractedText === 'string' ? {extractedText: job.extractedText} : {}),
        ...(job.errorCode ? {errorCode: job.errorCode} : {}),
        ...(job.errorMessage ? {errorMessage: job.errorMessage} : {}),
      },
    };
  });

  app.get('/v1/jobs/:id/download-url', async (req, reply) => {
    const {id} = req.params as {id: string};
    const query = req.query as {outputId?: string; archive?: string};

    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const [job] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), ownerFilter))
      .limit(1);

    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found.', 404);
    }

    if (job.expiresAt.getTime() <= Date.now() || job.status === 'expired' || job.status === 'cancelled' || job.deletedAt) {
      throw new AppError('JOB_EXPIRED', 'The 1-hour retention window has ended or the files were deleted.', 410);
    }

    if (job.status !== 'completed') {
      throw new AppError('PROCESSING_FAILED', 'Job output is not ready yet.', 400);
    }

    const outputsRows = await db
      .select()
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, job.id))
      .orderBy(asc(jobOutputs.sequenceOrder));

    const target =
      query.archive === 'true'
        ? outputsRows.find((o) => o.isArchive)
        : query.outputId
          ? outputsRows.find((o) => o.id === query.outputId)
          : outputsRows.find((o) => !o.isArchive) || outputsRows[0];

    if (!target || target.deletedAt) {
      throw new AppError('JOB_NOT_FOUND', 'Requested output file was not found.', 404);
    }

    const downloadUrl = await generatePresignedGetUrl({
      objectKey: target.objectKey,
      filename: target.filename,
      jobId: job.id,
      outputId: target.id,
    });

    return {
      requestId: req.id,
      data: {
        downloadUrl,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        filename: target.filename,
      },
    };
  });

  // Local dev fallback download stream (used only when R2 credentials are mock_*)
  app.get('/v1/jobs/:id/local-download/:outputId', async (req, reply) => {
    if (!isLocalStorageFallback()) {
      throw new AppError('JOB_NOT_FOUND', 'Local download endpoint is disabled in R2 mode.', 404);
    }

    const {id, outputId} = req.params as {id: string; outputId: string};
    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const [job] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), ownerFilter))
      .limit(1);

    if (!job || job.expiresAt.getTime() <= Date.now() || job.status === 'expired' || job.status === 'cancelled') {
      throw new AppError('JOB_EXPIRED', 'File has expired or been deleted.', 410);
    }

    const [target] = await db
      .select()
      .from(jobOutputs)
      .where(and(eq(jobOutputs.id, outputId), eq(jobOutputs.jobId, job.id)))
      .limit(1);

    if (!target) {
      throw new AppError('JOB_NOT_FOUND', 'Output file not found.', 404);
    }

    const safeName = sanitizeDownloadFilename(target.filename);
    reply.header('Content-Type', target.mimeType);
    reply.header('Content-Disposition', `attachment; filename="${safeName}"`);
    const stream = await readLocalFallbackStream(target.objectKey);
    return reply.send(stream);
  });

  app.delete('/v1/jobs/:id', async (req, reply) => {
    const {id} = req.params as {id: string};
    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const [job] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), ownerFilter))
      .limit(1);

    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found.', 404);
    }

    const now = new Date();
    const inputRows = await db
      .select({uploadId: uploads.id, objectKey: uploads.objectKey})
      .from(jobInputs)
      .innerJoin(uploads, eq(jobInputs.uploadId, uploads.id))
      .where(eq(jobInputs.jobId, job.id));

    const outputRows = await db
      .select({outputId: jobOutputs.id, uploadId: jobOutputs.uploadId, objectKey: jobOutputs.objectKey})
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, job.id));

    const keysToDelete = [
      ...inputRows.map((i) => i.objectKey),
      ...outputRows.map((o) => o.objectKey),
    ];

    await deleteObjectsBatch(keysToDelete);

    const uploadIdsToDelete = [
      ...inputRows.map((i) => i.uploadId),
      ...outputRows.map((o) => o.uploadId).filter((u): u is string => Boolean(u)),
    ];

    if (uploadIdsToDelete.length > 0) {
      await db
        .update(uploads)
        .set({status: 'deleted', deletedAt: now})
        .where(inArray(uploads.id, uploadIdsToDelete));
    }

    await db
      .update(jobOutputs)
      .set({deletedAt: now})
      .where(eq(jobOutputs.jobId, job.id));

    await db
      .update(jobs)
      .set({
        status: 'cancelled',
        stage: 'Deleted by user',
        extractedText: null,
        deletedAt: now,
        updatedAt: now,
      })
      .where(eq(jobs.id, job.id));

    return {
      requestId: req.id,
      data: {
        jobId: job.id,
        status: 'cancelled' as const,
        deletedAt: now.toISOString(),
      },
    };
  });
}