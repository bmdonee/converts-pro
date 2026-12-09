import {asc, eq} from 'drizzle-orm';
import {db} from '../db/index.js';
import {planConfigs, toolOverrides} from '../db/schema.js';
import {BACKEND_TOOLS, setRuntimeToolOverride} from '../config/tools.js';
import {env} from '../config/env.js';
import {AppError} from '../api/errors.js';

export type PlanTierId = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';

const PLAN_RANK: Record<PlanTierId, number> = {
  FREE: 0,
  STARTER: 1,
  PRO: 2,
  BUSINESS: 3,
};

export interface CentralizedPlanProfile {
  planId: PlanTierId;
  name: string;
  badge: string | null;
  tagline: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  dailyJobsLimit: number;
  dailyUnitsLimit: number;
  maxFileBytes: number;
  maxBatchTotalBytes: number;
  maxFilesPerJob: number;
  maxPdfPages: number;
  ocrMaxPages: number;
  concurrencyLimit: number;
  priority: number;
  checkoutEnabled: boolean;
}

let cachedPlans: Map<PlanTierId, CentralizedPlanProfile> | null = null;
let lastCacheMs = 0;

export function invalidatePlanCache(): void {
  cachedPlans = null;
  lastCacheMs = 0;
}

export async function getAllCentralizedPlans(): Promise<CentralizedPlanProfile[]> {
  if (cachedPlans && Date.now() - lastCacheMs < 15_000) {
    return Array.from(cachedPlans.values());
  }

  const rows = await db.select().from(planConfigs).orderBy(asc(planConfigs.priority));
  const map = new Map<PlanTierId, CentralizedPlanProfile>();

  for (const r of rows) {
    const pid = (['FREE', 'STARTER', 'PRO', 'BUSINESS'].includes(r.planId)
      ? r.planId
      : 'FREE') as PlanTierId;
    map.set(pid, {
      planId: pid,
      name: r.name,
      badge: r.badge,
      tagline: r.tagline,
      monthlyPriceCents: r.monthlyPriceCents,
      annualPriceCents: r.annualPriceCents,
      dailyJobsLimit: r.dailyJobsLimit,
      dailyUnitsLimit: r.dailyUnitsLimit,
      maxFileBytes: Number(r.maxFileBytes),
      maxBatchTotalBytes: Number(r.maxBatchTotalBytes),
      maxFilesPerJob: r.maxFilesPerJob,
      maxPdfPages: r.maxPdfPages,
      ocrMaxPages: r.ocrMaxPages,
      concurrencyLimit: r.concurrencyLimit,
      priority: r.priority,
      checkoutEnabled: r.checkoutEnabled,
    });
  }

  cachedPlans = map;
  lastCacheMs = Date.now();
  return Array.from(map.values());
}

export async function getPlanEntitlementProfile(
  planId: PlanTierId,
  actorType: 'guest' | 'user',
): Promise<CentralizedPlanProfile> {
  const plans = await getAllCentralizedPlans();
  const found = plans.find((p) => p.planId === planId) || plans[0];

  if (!found) {
    return {
      planId: 'FREE',
      name: 'Free Launch',
      badge: 'Active',
      tagline: 'Guest and free account access',
      monthlyPriceCents: 0,
      annualPriceCents: 0,
      dailyJobsLimit: actorType === 'guest' ? env.GUEST_DAILY_LIMIT : env.REGISTERED_FREE_DAILY_LIMIT,
      dailyUnitsLimit: actorType === 'guest' ? 8 : 15,
      maxFileBytes: 25 * 1024 * 1024,
      maxBatchTotalBytes: 50 * 1024 * 1024,
      maxFilesPerJob: 20,
      maxPdfPages: 50,
      ocrMaxPages: 10,
      concurrencyLimit: 1,
      priority: 1,
      checkoutEnabled: true,
    };
  }

  if (actorType === 'guest') {
    return {
      ...found,
      dailyJobsLimit: env.BYPASS_QUOTA_FOR_DEV ? 999999 : env.GUEST_DAILY_LIMIT,
      dailyUnitsLimit: env.BYPASS_QUOTA_FOR_DEV ? 999999 : 8,
      maxPdfPages: 50,
      ocrMaxPages: 10,
      maxFilesPerJob: 10,
    };
  }

  if (env.BYPASS_QUOTA_FOR_DEV) {
    return {
      ...found,
      dailyJobsLimit: 999999,
      dailyUnitsLimit: 999999,
    };
  }

  return found;
}

export async function getToolEntitlementRule(toolId: string): Promise<{
  enabled: boolean;
  minPlanId: PlanTierId;
  unitCost: number;
  maxFileBytesOverride?: number | null;
}> {
  const spec = BACKEND_TOOLS[toolId];
  const defaultUnitCost =
    spec?.isOcr || spec?.category === 'documents' || toolId === 'pdf-to-docx' || toolId === 'pdf-table-extractor'
      ? 2
      : 1;

  const [override] = await db
    .select()
    .from(toolOverrides)
    .where(eq(toolOverrides.toolId, toolId))
    .limit(1);

  if (!override) {
    return {
      enabled: true,
      minPlanId: 'FREE',
      unitCost: defaultUnitCost,
      maxFileBytesOverride: null,
    };
  }

  setRuntimeToolOverride(toolId, {
    enabled: override.enabled,
    maxFileBytesOverride: override.maxFileBytesOverride,
  });

  const minPlan = (['FREE', 'STARTER', 'PRO', 'BUSINESS'].includes(override.minPlanId)
    ? override.minPlanId
    : 'FREE') as PlanTierId;

  return {
    enabled: override.enabled,
    minPlanId: minPlan,
    unitCost: override.unitCost || defaultUnitCost,
    maxFileBytesOverride: override.maxFileBytesOverride,
  };
}

export async function assertToolPlanAccess(
  actorPlanId: PlanTierId,
  toolId: string,
): Promise<{unitCost: number; maxFileBytesOverride?: number | null}> {
  const rule = await getToolEntitlementRule(toolId);
  if (!rule.enabled) {
    throw new AppError('UNSUPPORTED_FORMAT', `Tool "${toolId}" is currently disabled by the administrator.`, 400);
  }

  const actorRank = PLAN_RANK[actorPlanId] ?? 0;
  const requiredRank = PLAN_RANK[rule.minPlanId] ?? 0;

  if (actorRank < requiredRank) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      `This tool requires the ${rule.minPlanId} plan or higher. Upgrade your plan on the Pricing page to unlock access.`,
      403,
      {requiredPlanId: rule.minPlanId},
    );
  }

  return {
    unitCost: rule.unitCost,
    maxFileBytesOverride: rule.maxFileBytesOverride,
  };
}