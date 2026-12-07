import crypto from 'node:crypto';
import type {FastifyReply, FastifyRequest} from 'fastify';
import {eq, gt, and, isNull} from 'drizzle-orm';
import {db} from '../db/index.js';
import {adminSessions, guestSessions, users} from '../db/schema.js';
import {env} from '../config/env.js';

export const GUEST_COOKIE_NAME = 'fc_guest_token';
export const USER_COOKIE_NAME = 'fc_user_session';
export const ADMIN_COOKIE_NAME = 'fc_admin_session';

export interface RequestActor {
  actorType: 'guest' | 'user';
  userId: string | null;
  guestSessionId: string | null;
  email?: string;
  firstName?: string;
  lastName?: string;
  company?: string | null;
  countryCode?: string;
  mobileNumber?: string;
  authProvider?: 'email' | 'google';
  role: 'user' | 'admin' | 'super_admin';
  adminRole?: string | null;
  planId: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  dailyJobsLimit: number;
  defaultStripMetadata: boolean;
  ipHash: string;
  ownerKey: string;
}

import {getPlanEntitlementProfile} from '../services/entitlementService.js';

export function hashWithSalt(value: string, salt: string = env.IP_HASH_SALT): string {
  return crypto.createHmac('sha256', salt).update(value).digest('hex');
}

export function hashRawToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getClientIpHash(req: FastifyRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
    req.ip ||
    '127.0.0.1';
  return hashWithSalt(rawIp);
}

export async function createOrRefreshGuestSession(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<{sessionId: string; expiresAt: Date; rawToken: string; defaultStripMetadata: boolean}> {
  const existingActor = await resolveOptionalActor(req);
  if (existingActor && existingActor.guestSessionId) {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await db
      .update(guestSessions)
      .set({expiresAt})
      .where(eq(guestSessions.id, existingActor.guestSessionId));
    return {
      sessionId: existingActor.guestSessionId,
      expiresAt,
      rawToken: 'existing',
      defaultStripMetadata: existingActor.defaultStripMetadata,
    };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashRawToken(rawToken);
  const ipHash = getClientIpHash(req);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const [created] = await db
    .insert(guestSessions)
    .values({
      tokenHash,
      ipHash,
      expiresAt,
    })
    .returning();

  reply.setCookie(GUEST_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    signed: true,
    expires: expiresAt,
  });

  return {
    sessionId: created.id,
    expiresAt: created.expiresAt,
    rawToken,
    defaultStripMetadata: created.defaultStripMetadata,
  };
}

export async function resolveOptionalActor(req: FastifyRequest): Promise<RequestActor | null> {
  const ipHash = getClientIpHash(req);

  // 1A. Check stateful revocable admin session cookie (admin_sessions table)
  const rawAdminCookie = req.cookies[ADMIN_COOKIE_NAME];
  if (rawAdminCookie) {
    const unsignedAdmin = req.unsignCookie(rawAdminCookie);
    if (unsignedAdmin.valid && unsignedAdmin.value) {
      const tokenHash = hashRawToken(unsignedAdmin.value);
      const [adminSess] = await db
        .select()
        .from(adminSessions)
        .where(
          and(
            eq(adminSessions.tokenHash, tokenHash),
            isNull(adminSessions.revokedAt),
            gt(adminSessions.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (adminSess) {
        const [adminUser] = await db
          .select()
          .from(users)
          .where(and(eq(users.id, adminSess.userId), eq(users.status, 'active')))
          .limit(1);

        if (adminUser && (adminUser.role === 'super_admin' || adminUser.role === 'admin')) {
          return {
            actorType: 'user',
            userId: adminUser.id,
            guestSessionId: null,
            email: adminUser.email,
            firstName: adminUser.firstName,
            lastName: adminUser.lastName,
            company: adminUser.company,
            countryCode: adminUser.countryCode,
            mobileNumber: adminUser.mobileNumber,
            authProvider: 'email',
            role: adminUser.role === 'super_admin' ? 'super_admin' : 'admin',
            adminRole: adminUser.adminRole || 'super_admin',
            planId: 'BUSINESS',
            dailyJobsLimit: 999999,
            defaultStripMetadata: adminUser.defaultStripMetadata,
            ipHash,
            ownerKey: `user:${adminUser.id}`,
          };
        }
      }
    }
  }

  // 1B. Check customer user session cookie
  const rawUserCookie = req.cookies[USER_COOKIE_NAME];
  if (rawUserCookie) {
    const unsigned = req.unsignCookie(rawUserCookie);
    if (unsigned.valid && unsigned.value) {
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, unsigned.value), eq(users.status, 'active')))
        .limit(1);

      if (user) {
        const planId = (['FREE', 'STARTER', 'PRO', 'BUSINESS'].includes(user.planId)
          ? user.planId
          : 'FREE') as RequestActor['planId'];
        const role: RequestActor['role'] =
          user.role === 'super_admin'
            ? 'super_admin'
            : user.role === 'admin'
              ? 'admin'
              : 'user';
        const planProfile = await getPlanEntitlementProfile(planId, 'user');
        return {
          actorType: 'user',
          userId: user.id,
          guestSessionId: null,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          company: user.company,
          countryCode: user.countryCode,
          mobileNumber: user.mobileNumber,
          authProvider: user.authProvider === 'google' ? 'google' : 'email',
          role,
          adminRole: user.adminRole,
          planId,
          dailyJobsLimit: planProfile.dailyJobsLimit,
          defaultStripMetadata: user.defaultStripMetadata,
          ipHash,
          ownerKey: `user:${user.id}`,
        };
      }
    }
  }

  // 2. Check signed guest cookie or X-Guest-Token header fallback
  let guestRawToken: string | null = null;
  const rawGuestCookie = req.cookies[GUEST_COOKIE_NAME];
  if (rawGuestCookie) {
    const unsigned = req.unsignCookie(rawGuestCookie);
    if (unsigned.valid && unsigned.value) {
      guestRawToken = unsigned.value;
    }
  }
  if (!guestRawToken && typeof req.headers['x-guest-token'] === 'string') {
    guestRawToken = req.headers['x-guest-token'].trim();
  }

  if (guestRawToken) {
    const tokenHash = hashRawToken(guestRawToken);
    const [session] = await db
      .select()
      .from(guestSessions)
      .where(and(eq(guestSessions.tokenHash, tokenHash), gt(guestSessions.expiresAt, new Date())))
      .limit(1);

    if (session) {
      return {
        actorType: 'guest',
        userId: null,
        guestSessionId: session.id,
        role: 'user',
        planId: 'FREE',
        dailyJobsLimit: env.BYPASS_QUOTA_FOR_DEV ? 999999 : env.GUEST_DAILY_LIMIT,
        defaultStripMetadata: session.defaultStripMetadata,
        ipHash,
        ownerKey: `guest:${session.id}`,
      };
    }
  }

  return null;
}

export async function requireActor(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<RequestActor> {
  const existing = await resolveOptionalActor(req);
  if (existing) return existing;

  const created = await createOrRefreshGuestSession(req, reply);
  return {
    actorType: 'guest',
    userId: null,
    guestSessionId: created.sessionId,
    role: 'user',
    planId: 'FREE',
    dailyJobsLimit: env.BYPASS_QUOTA_FOR_DEV ? 999999 : env.GUEST_DAILY_LIMIT,
    defaultStripMetadata: created.defaultStripMetadata,
    ipHash: getClientIpHash(req),
    ownerKey: `guest:${created.sessionId}`,
  };
}