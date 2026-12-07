import path from 'node:path';
import type {FastifyInstance} from 'fastify';
import {and, eq} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db/index.js';
import {uploads} from '../../db/schema.js';
import {getActiveToolSpec} from '../../config/tools.js';
import {requireActor} from '../actor.js';
import {AppError} from '../errors.js';
import {assertQuotaAvailable} from '../../services/usageService.js';
import {assertToolPlanAccess, getPlanEntitlementProfile} from '../../services/entitlementService.js';
import {
  deleteObjectsBatch,
  generatePresignedPutUrl,
  generateRandomObjectKey,
  isLocalStorageFallback,
  sanitizeDownloadFilename,
  saveLocalFallbackUpload,
  verifyObjectExists,
} from '../../services/storageService.js';

const initiateSchema = z.object({
  toolId: z.string().min(1),
  filename: z.string().min(1).max(255),
  sizeBytes: z.number().int().positive(),
  mimeType: z.string().min(1).max(120),
});

const completeSchema = z.object({
  etag: z.string().optional(),
  sizeBytes: z.number().int().positive(),
});

export async function registerUploadRoutes(app: FastifyInstance): Promise<void> {
  // Allow raw binary body for local fallback PUT endpoint
  app.addContentTypeParser(
    [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'image/tiff',
      'image/svg+xml',
      'image/heic',
      'image/heif',
      'text/markdown',
      'text/xml',
      'application/xml',
      'application/pdf',
      'application/zip',
      'application/epub+zip',
      'application/gzip',
      'application/x-gzip',
      'application/x-tar',
      'application/x-gtar',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/html',
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ],
    {parseAs: 'buffer', bodyLimit: 30 * 1024 * 1024},
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.post('/v1/uploads/initiate', async (req, reply) => {
    const parsed = initiateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid upload initiation request.', 400);
    }

    // Check Emergency Upload Pause / Maintenance Switch
    const {systemAnnouncements} = await import('../../db/schema.js');
    const [pausedNotice] = await db
      .select()
      .from(systemAnnouncements)
      .where(and(eq(systemAnnouncements.active, true), eq(systemAnnouncements.pauseUploads, true)))
      .limit(1);

    if (pausedNotice) {
      throw new AppError(
        'RATE_LIMITED',
        pausedNotice.message || 'File uploads are temporarily paused for scheduled maintenance. Please try again shortly.',
        503,
      );
    }

    const tool = getActiveToolSpec(parsed.data.toolId);
    if (!tool) {
      throw new AppError('UNSUPPORTED_FORMAT', `Tool "${parsed.data.toolId}" is not available.`, 400);
    }

    const actor = await requireActor(req, reply);
    const toolRule = await assertToolPlanAccess(actor.planId, tool.toolId);
    const planProfile = await getPlanEntitlementProfile(actor.planId, actor.actorType);
    const effectiveMaxBytes = toolRule.maxFileBytesOverride ?? Math.max(tool.maxFileBytes, planProfile.maxFileBytes);

    if (parsed.data.sizeBytes > effectiveMaxBytes) {
      throw new AppError(
        'FILE_TOO_LARGE',
        `File size exceeds the ${Math.round(effectiveMaxBytes / (1024 * 1024))} MB limit for your ${planProfile.name} plan.`,
        400,
      );
    }

    const ext = path.extname(parsed.data.filename).toLowerCase();
    const mime = parsed.data.mimeType.toLowerCase();
    if (!tool.allowedExtensions.includes(ext) && !tool.allowedMimes.includes(mime)) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `Format not supported by ${tool.title}. Allowed: ${tool.allowedExtensions.join(', ').toUpperCase()}.`,
        400,
      );
    }

    await assertQuotaAvailable(actor, {requiredUnits: toolRule.unitCost});

    const objectKey = generateRandomObjectKey('inputs');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour hard retention

    const [created] = await db
      .insert(uploads)
      .values({
        ownerUserId: actor.userId,
        guestSessionId: actor.guestSessionId,
        toolId: tool.toolId,
        objectKey,
        originalName: sanitizeDownloadFilename(parsed.data.filename),
        declaredMime: mime,
        sizeBytes: parsed.data.sizeBytes,
        status: 'created',
        expiresAt,
      })
      .returning();

    const {presignedPutUrl, requiredHeaders} = await generatePresignedPutUrl({
      objectKey,
      mimeType: mime,
      sizeBytes: parsed.data.sizeBytes,
      uploadId: created.id,
    });

    return {
      requestId: req.id,
      data: {
        uploadId: created.id,
        presignedPutUrl,
        requiredHeaders,
        expiresAt: created.expiresAt.toISOString(),
      },
    };
  });

  // Local development PUT receiver (used only when R2 credentials are set to mock_*)
  app.put('/v1/uploads/:id/local-put', async (req, reply) => {
    if (!isLocalStorageFallback()) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Direct local upload is disabled in R2 mode.', 404);
    }

    const {id} = req.params as {id: string};
    const [upload] = await db.select().from(uploads).where(eq(uploads.id, id)).limit(1);
    if (!upload || upload.expiresAt.getTime() <= Date.now()) {
      throw new AppError('JOB_NOT_FOUND', 'Upload session not found or expired.', 404);
    }

    const bodyBuffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : '');

    if (bodyBuffer.length > upload.sizeBytes || bodyBuffer.length === 0) {
      throw new AppError('FILE_TOO_LARGE', 'Uploaded byte size does not match authorized size.', 400);
    }

    const etag = await saveLocalFallbackUpload(upload.objectKey, bodyBuffer);
    reply.header('ETag', `"${etag}"`);
    return reply.status(200).send();
  });

  app.post('/v1/uploads/:id/complete', async (req, reply) => {
    const {id} = req.params as {id: string};
    const parsed = completeSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid upload completion payload.', 400);
    }

    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(uploads.ownerUserId, actor.userId)
        : eq(uploads.guestSessionId, actor.guestSessionId!);

    const [upload] = await db
      .select()
      .from(uploads)
      .where(and(eq(uploads.id, id), ownerFilter))
      .limit(1);

    if (!upload) {
      throw new AppError('JOB_NOT_FOUND', 'Upload record not found.', 404);
    }

    if (upload.expiresAt.getTime() <= Date.now()) {
      throw new AppError('JOB_EXPIRED', 'Upload authorization has expired.', 410);
    }

    const tool = getActiveToolSpec(upload.toolId);
    const maxAllowed = tool?.maxFileBytes ?? 25 * 1024 * 1024;

    const head = await verifyObjectExists(upload.objectKey);
    if (!head.exists || head.sizeBytes <= 0) {
      throw new AppError('JOB_NOT_FOUND', 'Uploaded object was not found in storage.', 400);
    }

    if (head.sizeBytes > maxAllowed) {
      await deleteObjectsBatch([upload.objectKey]);
      await db
        .update(uploads)
        .set({status: 'deleted', deletedAt: new Date()})
        .where(eq(uploads.id, upload.id));
      throw new AppError('FILE_TOO_LARGE', 'Uploaded object exceeds the maximum file size limit.', 400);
    }

    const finalEtag = head.etag || parsed.data.etag || 'verified';
    await db
      .update(uploads)
      .set({
        status: 'uploaded',
        sizeBytes: head.sizeBytes,
        etag: finalEtag,
      })
      .where(eq(uploads.id, upload.id));

    return {
      requestId: req.id,
      data: {
        uploadId: upload.id,
        status: 'uploaded' as const,
        sizeBytes: head.sizeBytes,
        etag: finalEtag,
        expiresAt: upload.expiresAt.toISOString(),
      },
    };
  });
}