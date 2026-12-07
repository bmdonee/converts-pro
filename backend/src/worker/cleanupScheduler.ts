import {and, inArray, isNull, lte, ne} from 'drizzle-orm';
import {db} from '../db/index.js';
import {jobOutputs, jobs, uploads} from '../db/schema.js';
import {deleteObjectsBatch} from '../services/storageService.js';

export async function runOneHourExpiryCleanup(now: Date = new Date()): Promise<{
  expiredUploadsCount: number;
  expiredOutputsCount: number;
  expiredJobsCount: number;
}> {
  // 1. Find expired uploads that have not yet been deleted
  const expiredUploads = await db
    .select({id: uploads.id, objectKey: uploads.objectKey})
    .from(uploads)
    .where(and(lte(uploads.expiresAt, now), isNull(uploads.deletedAt)))
    .limit(500);

  // 2. Find expired job_outputs that have not yet been deleted
  const expiredOutputs = await db
    .select({id: jobOutputs.id, objectKey: jobOutputs.objectKey})
    .from(jobOutputs)
    .where(and(lte(jobOutputs.expiresAt, now), isNull(jobOutputs.deletedAt)))
    .limit(500);

  const objectKeysToDelete = [
    ...expiredUploads.map((u) => u.objectKey),
    ...expiredOutputs.map((o) => o.objectKey),
  ];

  if (objectKeysToDelete.length > 0) {
    await deleteObjectsBatch(objectKeysToDelete);
  }

  if (expiredUploads.length > 0) {
    await db
      .update(uploads)
      .set({status: 'deleted', deletedAt: now})
      .where(inArray(uploads.id, expiredUploads.map((u) => u.id)));
  }

  if (expiredOutputs.length > 0) {
    await db
      .update(jobOutputs)
      .set({deletedAt: now})
      .where(inArray(jobOutputs.id, expiredOutputs.map((o) => o.id)));
  }

  // 3. Transition expired jobs and wipe any stored OCR extracted_text
  const expiredJobs = await db
    .select({id: jobs.id})
    .from(jobs)
    .where(
      and(
        lte(jobs.expiresAt, now),
        ne(jobs.status, 'expired'),
        ne(jobs.status, 'cancelled'),
      ),
    )
    .limit(500);

  if (expiredJobs.length > 0) {
    await db
      .update(jobs)
      .set({
        status: 'expired',
        stage: 'Expired',
        extractedText: null,
        deletedAt: now,
        updatedAt: now,
      })
      .where(inArray(jobs.id, expiredJobs.map((j) => j.id)));
  }

  return {
    expiredUploadsCount: expiredUploads.length,
    expiredOutputsCount: expiredOutputs.length,
    expiredJobsCount: expiredJobs.length,
  };
}

export function startCleanupScheduler(intervalMs = 60_000): NodeJS.Timeout {
  return setInterval(async () => {
    try {
      const res = await runOneHourExpiryCleanup();
      if (res.expiredJobsCount > 0 || res.expiredUploadsCount > 0) {
        console.log(
          JSON.stringify({
            msg: 'One-hour retention cleanup tick completed',
            ...res,
            timestamp: new Date().toISOString(),
          }),
        );
      }
    } catch (err) {
      console.error('Retention cleanup tick error:', err);
    }
  }, intervalMs);
}