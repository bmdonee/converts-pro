import {and, eq, gte, inArray, sql} from 'drizzle-orm';
import {env} from '../config/env.js';
import {db} from '../db/index.js';
import {jobs, usageCounters, usageLedger} from '../db/schema.js';
import type {RequestActor} from '../api/actor.js';
import {AppError} from '../api/errors.js';
import {getPlanEntitlementProfile} from './entitlementService.js';

export function currentUtcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function startOfCurrentUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
}

export function nextUtcMidnightIso(): string {
  const now = new Date();
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0),
  );
  return next.toISOString();
}

export async function getActorUsageSummary(actor: RequestActor) {
  const today = currentUtcDateString();
  const todayStart = startOfCurrentUtcDay();
  const planProfile = await getPlanEntitlementProfile(actor.planId, actor.actorType);

  const [counter] = await db
    .select()
    .from(usageCounters)
    .where(and(eq(usageCounters.ownerKey, actor.ownerKey), eq(usageCounters.periodDate, today)))
    .limit(1);

  const [ipCounter] = await db
    .select()
    .from(usageCounters)
    .where(
      and(eq(usageCounters.ownerKey, `ip:${actor.ipHash}`), eq(usageCounters.periodDate, today)),
    )
    .limit(1);

  const ownerCondition =
    actor.actorType === 'user' && actor.userId
      ? eq(jobs.ownerUserId, actor.userId)
      : eq(jobs.guestSessionId, actor.guestSessionId!);

  const activeRows = await db
    .select({id: jobs.id})
    .from(jobs)
    .where(and(ownerCondition, inArray(jobs.status, ['queued', 'processing'])));

  // Sum active reserved + settled usage units for today from usage_ledger
  const [unitRow] = await db
    .select({
      unitsUsed: sql<number>`coalesce(sum(${usageLedger.unitsReserved}) filter (where ${usageLedger.status} in ('reserved', 'settled')), 0)::int`,
    })
    .from(usageLedger)
    .where(and(eq(usageLedger.ownerKey, actor.ownerKey), gte(usageLedger.createdAt, todayStart)));

  const jobsUsed = Math.max(
    counter?.jobsCount ?? 0,
    actor.actorType === 'guest' ? (ipCounter?.jobsCount ?? 0) : 0,
  );
  const bytesUsed = Math.max(
    counter?.bytesUploaded ?? 0,
    actor.actorType === 'guest' ? (ipCounter?.bytesUploaded ?? 0) : 0,
  );
  const unitsUsed = Math.max(unitRow?.unitsUsed ?? 0, jobsUsed);

  return {
    planId: actor.planId,
    planName: planProfile.name,
    actorType: actor.actorType,
    jobsUsed,
    dailyJobsLimit: planProfile.dailyJobsLimit,
    unitsUsed,
    dailyUnitsLimit: planProfile.dailyUnitsLimit,
    unitsRemaining: Math.max(0, planProfile.dailyUnitsLimit - unitsUsed),
    bytesUsed,
    dailyBytesLimit: planProfile.dailyJobsLimit * planProfile.maxBatchTotalBytes,
    maxFileBytes: planProfile.maxFileBytes,
    maxBatchTotalBytes: planProfile.maxBatchTotalBytes,
    maxPdfPages: planProfile.maxPdfPages,
    ocrMaxPages: planProfile.ocrMaxPages,
    activeJobsCount: activeRows.length,
    concurrencyLimit: planProfile.concurrencyLimit,
    priority: planProfile.priority,
    resetAt: nextUtcMidnightIso(),
  };
}

export async function assertQuotaAvailable(
  actor: RequestActor,
  options: {checkConcurrency?: boolean; requiredUnits?: number} = {},
): Promise<void> {
  if (env.BYPASS_QUOTA_FOR_DEV) {
    return;
  }
  const summary = await getActorUsageSummary(actor);
  const neededUnits = options.requiredUnits ?? 1;

  if (summary.jobsUsed >= summary.dailyJobsLimit) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      `Daily limit of ${summary.dailyJobsLimit} tasks reached for the ${summary.planName} plan. Upgrade your plan or wait until ${summary.resetAt}.`,
      429,
      {resetAt: summary.resetAt, planId: actor.planId},
    );
  }

  if (summary.unitsUsed + neededUnits > summary.dailyUnitsLimit) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      `Insufficient daily usage units (${summary.unitsRemaining} unit(s) remaining, task requires ${neededUnits} unit(s)). Upgrade your plan for a higher unit balance.`,
      429,
      {resetAt: summary.resetAt, unitsRemaining: summary.unitsRemaining},
    );
  }

  if (options.checkConcurrency && summary.activeJobsCount >= summary.concurrencyLimit) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      `Your ${summary.planName} plan allows ${summary.concurrencyLimit} concurrent active task(s). Wait for your active job to finish or upgrade for higher concurrency.`,
      429,
    );
  }
}

/**
 * Step 1: Reserve usage units before worker execution starts.
 */
export async function reserveJobUsage(params: {
  jobId: string;
  ownerKey: string;
  ipHash: string;
  unitsReserved: number;
  bytesReserved: number;
}): Promise<void> {
  await db.insert(usageLedger).values({
    jobId: params.jobId,
    ownerKey: params.ownerKey,
    ipHash: params.ipHash,
    unitsReserved: params.unitsReserved,
    bytesReserved: params.bytesReserved,
    status: 'reserved',
  });
}

/**
 * Step 2A: Settle reserved usage units when the job completes and passes output verification.
 */
export async function incrementActorUsage(
  actor: {ownerKey: string; ipHash: string; jobId?: string; unitsUsed?: number},
  bytesProcessed: number,
): Promise<void> {
  const today = currentUtcDateString();
  const keys = Array.from(new Set([actor.ownerKey, `ip:${actor.ipHash}`]));
  const units = actor.unitsUsed ?? 1;

  if (actor.jobId) {
    const updated = await db
      .update(usageLedger)
      .set({status: 'settled', updatedAt: new Date()})
      .where(and(eq(usageLedger.jobId, actor.jobId), eq(usageLedger.status, 'reserved')))
      .returning();

    if (updated.length === 0) {
      await db.insert(usageLedger).values({
        jobId: actor.jobId,
        ownerKey: actor.ownerKey,
        ipHash: actor.ipHash,
        unitsReserved: units,
        bytesReserved: bytesProcessed,
        status: 'settled',
      });
    }
  }

  for (const key of keys) {
    await db
      .insert(usageCounters)
      .values({
        ownerKey: key,
        periodDate: today,
        jobsCount: 1,
        bytesUploaded: bytesProcessed,
      })
      .onConflictDoUpdate({
        target: [usageCounters.ownerKey, usageCounters.periodDate],
        set: {
          jobsCount: sql`${usageCounters.jobsCount} + 1`,
          bytesUploaded: sql`${usageCounters.bytesUploaded} + ${bytesProcessed}`,
          updatedAt: new Date(),
        },
      });
  }
}

/**
 * Step 2B: Automatically refund/release reserved usage units if the job fails or is cancelled.
 */
export async function recordRefundedJobLedger(params: {
  jobId: string;
  ownerKey: string;
  ipHash: string;
  bytesReserved: number;
}): Promise<void> {
  const updated = await db
    .update(usageLedger)
    .set({status: 'refunded', updatedAt: new Date()})
    .where(and(eq(usageLedger.jobId, params.jobId), eq(usageLedger.status, 'reserved')))
    .returning();

  if (updated.length === 0) {
    await db.insert(usageLedger).values({
      jobId: params.jobId,
      ownerKey: params.ownerKey,
      ipHash: params.ipHash,
      unitsReserved: 1,
      bytesReserved: params.bytesReserved,
      status: 'refunded',
    });
  }
}