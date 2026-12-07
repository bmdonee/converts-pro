import crypto from 'node:crypto';
import type {FastifyInstance} from 'fastify';
import {and, asc, eq, gt, isNull, sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../db/index.js';
import {jobOutputs, jobs, shareLinks} from '../db/schema.js';
import {env} from '../config/env.js';
import {hashRawToken, requireActor} from '../api/actor.js';
import {AppError} from '../api/errors.js';
import {generatePresignedGetUrl} from './storageService.js';

const createShareSchema = z.object({
  jobId: z.string().uuid(),
  outputId: z.string().uuid().optional(),
  archive: z.boolean().optional(),
});

export async function registerShareRoutes(app: FastifyInstance): Promise<void> {
  // 1. Create a temporary 1-hour share link for a completed job output
  app.post('/v1/shares', async (req, reply) => {
    const parsed = createShareSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid share link request.', 400);
    }

    const actor = await requireActor(req, reply);
    const ownerFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(jobs.ownerUserId, actor.userId)
        : eq(jobs.guestSessionId, actor.guestSessionId!);

    const [job] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, parsed.data.jobId), ownerFilter))
      .limit(1);

    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'Job not found.', 404);
    }

    if (job.expiresAt.getTime() <= Date.now() || job.status !== 'completed' || job.deletedAt) {
      throw new AppError('JOB_EXPIRED', 'Cannot create a share link for an expired or incomplete job.', 410);
    }

    const outputsRows = await db
      .select()
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, job.id))
      .orderBy(asc(jobOutputs.sequenceOrder));

    const targetOutput = parsed.data.archive
      ? outputsRows.find((o) => o.isArchive)
      : parsed.data.outputId
        ? outputsRows.find((o) => o.id === parsed.data.outputId)
        : outputsRows.find((o) => !o.isArchive) || outputsRows[0];

    if (!targetOutput || targetOutput.deletedAt) {
      throw new AppError('JOB_NOT_FOUND', 'Output file not found.', 404);
    }

    // Generate high-entropy 256-bit opaque token; store only its SHA-256 hash
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashRawToken(rawToken);
    // Share link expires no later than the output file's 1-hour expiry
    const expiresAt = targetOutput.expiresAt;

    const [created] = await db
      .insert(shareLinks)
      .values({
        ownerKey: actor.ownerKey,
        jobId: job.id,
        jobOutputId: targetOutput.id,
        tokenHash,
        expiresAt,
      })
      .returning();

    const baseUrl = env.FRONTEND_URL.replace(/\/+$/, '');
    const shareUrl = `${baseUrl}/share/${encodeURIComponent(rawToken)}`;

    return reply.status(201).send({
      requestId: req.id,
      data: {
        shareId: created.id,
        token: rawToken,
        shareUrl,
        filename: targetOutput.filename,
        expiresAt: created.expiresAt.toISOString(),
      },
    });
  });

  // 2. Redeem a share token -> validate expiry & revocation -> issue short-lived R2 GET URL
  app.get('/v1/shares/:token', async (req) => {
    const {token} = req.params as {token: string};
    if (!token || token.length < 16) {
      throw new AppError('JOB_NOT_FOUND', 'Invalid share link token.', 404);
    }

    const tokenHash = hashRawToken(token);
    const [share] = await db
      .select()
      .from(shareLinks)
      .where(
        and(
          eq(shareLinks.tokenHash, tokenHash),
          isNull(shareLinks.revokedAt),
          gt(shareLinks.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!share) {
      throw new AppError(
        'JOB_EXPIRED',
        'This temporary share link has expired or been revoked by the owner.',
        410,
      );
    }

    const [output] = await db
      .select()
      .from(jobOutputs)
      .where(and(eq(jobOutputs.id, share.jobOutputId), isNull(jobOutputs.deletedAt)))
      .limit(1);

    if (!output || output.expiresAt.getTime() <= Date.now()) {
      throw new AppError('JOB_EXPIRED', 'The shared output file has expired under the 1-hour retention policy.', 410);
    }

    await db
      .update(shareLinks)
      .set({accessCount: sql`${shareLinks.accessCount} + 1`})
      .where(eq(shareLinks.id, share.id));

    const downloadUrl = await generatePresignedGetUrl({
      objectKey: output.objectKey,
      filename: output.filename,
      jobId: share.jobId,
      outputId: output.id,
    });

    return {
      requestId: req.id,
      data: {
        filename: output.filename,
        mimeType: output.mimeType,
        sizeBytes: output.sizeBytes,
        expiresAt: share.expiresAt.toISOString(),
        downloadUrl,
      },
    };
  });

  // 3. Revoke a share link immediately
  app.delete('/v1/shares/:id', async (req, reply) => {
    const {id} = req.params as {id: string};
    const actor = await requireActor(req, reply);

    await db
      .update(shareLinks)
      .set({revokedAt: new Date()})
      .where(and(eq(shareLinks.id, id), eq(shareLinks.ownerKey, actor.ownerKey)));

    return {
      requestId: req.id,
      data: {revoked: true, shareId: id},
    };
  });
}