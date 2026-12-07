import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import argon2 from 'argon2';
import {and, desc, eq, gt, inArray, isNull, sql} from 'drizzle-orm';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
import {z} from 'zod';
import {db} from '../../db/index.js';
import {
  adminSessions,
  auditEvents,
  billingEvents,
  entitlements,
  favorites,
  invoices,
  jobOutputs,
  jobs,
  planConfigs,
  savedPresets,
  subscriptions,
  supportTickets,
  systemAnnouncements,
  toolOverrides,
  uploads,
  usageCounters,
  usageLedger,
  users,
} from '../../db/schema.js';
import {BACKEND_TOOLS, getActiveToolSpec, setRuntimeToolOverride} from '../../config/tools.js';
import {env} from '../../config/env.js';
import {
  ADMIN_COOKIE_NAME,
  getClientIpHash,
  hashRawToken,
  requireActor,
  resolveOptionalActor,
  type RequestActor,
} from '../actor.js';
import {AppError} from '../errors.js';
import {safeExecFile} from '../../engines/types.js';
import {runOneHourExpiryCleanup} from '../../worker/cleanupScheduler.js';
import {sendTransactionalEmail} from '../../services/emailService.js';

function isAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<RequestActor> {
  // Prevent browser Back-button / proxy caching on all protected admin responses
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  reply.header('Pragma', 'no-cache');
  reply.header('Expires', '0');

  const rawAdminCookie = req.cookies[ADMIN_COOKIE_NAME];
  const headerToken =
    typeof req.headers['x-admin-session'] === 'string'
      ? req.headers['x-admin-session'].trim()
      : null;

  let rawToken: string | null = null;
  if (rawAdminCookie) {
    const unsigned = req.unsignCookie(rawAdminCookie);
    if (unsigned.valid && unsigned.value) {
      rawToken = unsigned.value;
    }
  }
  if (!rawToken && headerToken) {
    rawToken = headerToken;
  }

  if (rawToken) {
    const tokenHash = hashRawToken(rawToken);
    const [sess] = await db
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

    if (sess) {
      const [adminUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, sess.userId), eq(users.status, 'active')))
        .limit(1);

      if (adminUser && isAdminRole(adminUser.role)) {
        return {
          actorType: 'user',
          userId: adminUser.id,
          guestSessionId: null,
          email: adminUser.email,
          firstName: adminUser.firstName,
          lastName: adminUser.lastName,
          role: adminUser.role === 'super_admin' ? 'super_admin' : 'admin',
          adminRole: adminUser.adminRole || 'super_admin',
          planId: 'BUSINESS',
          dailyJobsLimit: 999999,
          defaultStripMetadata: true,
          ipHash: sess.ipHash,
          ownerKey: `user:${adminUser.id}`,
        };
      }
    }
  }

  throw new AppError(
    'UNSUPPORTED_FORMAT',
    'Administrator session expired, revoked, or unauthorized. Please sign in at the security gate.',
    403,
  );
}

export function generateStrongTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const bytes = crypto.randomBytes(16);

  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < 16; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  return chars.join('');
}

const adminLoginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
});

const createAdminTeamMemberSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  adminRole: z.string().trim().default('super_admin'),
  countryCode: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/)
    .default('+971'),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[\d\s-]{6,18}$/, 'Enter a valid mobile number.'),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128).optional(),
  sendEmail: z.boolean().optional(),
});

const favoriteBodySchema = z.object({
  toolId: z.string().min(1).max(80),
});

const presetBodySchema = z.object({
  name: z.string().min(1).max(60),
  toolId: z.string().min(1).max(80),
  settings: z.record(z.unknown()),
});

const supportTicketSchema = z.object({
  topic: z.string().min(2).max(80),
  jobId: z.string().max(120).optional(),
  email: z.string().email().max(255).optional().or(z.literal('')),
  message: z.string().min(10).max(2000),
});

const adminUserUpdateSchema = z.object({
  role: z.enum(['user', 'admin', 'super_admin']).optional(),
  planId: z.enum(['FREE', 'STARTER', 'PRO', 'BUSINESS']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

const adminTicketUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']),
});

const announcementSchema = z.object({
  message: z.string().trim().min(3).max(500),
  tone: z.enum(['info', 'warning', 'maintenance']).default('info'),
  pauseUploads: z.boolean().default(false),
});

const subscribePlanSchema = z.object({
  planId: z.enum(['FREE', 'STARTER', 'PRO', 'BUSINESS']),
  billingPeriod: z.enum(['monthly', 'annual']).default('monthly'),
});

export async function registerWorkspaceAndAdminRoutes(app: FastifyInstance): Promise<void> {
  // =========================================================================
  // 1. DEDICATED STEALTH ADMIN AUTHENTICATION (/v1/admin-auth/*)
  // =========================================================================
  app.post('/v1/admin-auth/login', async (req, reply) => {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid administrator credentials.', 401);
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user || user.status !== 'active' || !isAdminRole(user.role) || !user.passwordHash) {
      await db.insert(auditEvents).values({
        actorType: 'admin',
        actorId: normalizedEmail,
        eventType: 'admin.login.failed',
        requestId: String(req.id),
      });
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid administrator credentials.', 401);
    }

    const validPassword = await argon2.verify(user.passwordHash, parsed.data.password);
    if (!validPassword) {
      await db.insert(auditEvents).values({
        actorType: 'admin',
        actorId: user.id,
        eventType: 'admin.login.failed_password',
        requestId: String(req.id),
      });
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid administrator credentials.', 401);
    }

    const now = new Date();
    await db
      .update(users)
      .set({lastLoginAt: now, updatedAt: now})
      .where(eq(users.id, user.id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: user.id,
      eventType: 'admin.login.success',
      requestId: String(req.id),
    });

    // Create stateful, revocable admin session token (store only SHA-256 hash in PostgreSQL)
    const rawSessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashRawToken(rawSessionToken);
    const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000); // 12 hours
    const ipHash = getClientIpHash(req);
    const userAgent =
      typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent'].slice(0, 255)
        : null;

    const [createdSess] = await db
      .insert(adminSessions)
      .values({
        userId: user.id,
        tokenHash,
        role: user.role,
        ipHash,
        userAgent,
        expiresAt,
      })
      .returning();

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    reply.setCookie(ADMIN_COOKIE_NAME, rawSessionToken, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
      signed: true,
      maxAge: 12 * 60 * 60,
    });

    return {
      requestId: req.id,
      data: {
        authenticated: true,
        sessionId: createdSess.id,
        id: user.id,
        email: user.email,
        fullName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Super Admin',
        role: user.role,
        adminRole: user.adminRole || 'super_admin',
        expiresAt: expiresAt.toISOString(),
      },
    };
  });

  app.post('/v1/admin-auth/logout', async (req, reply) => {
    const rawAdminCookie = req.cookies[ADMIN_COOKIE_NAME];
    if (rawAdminCookie) {
      const unsigned = req.unsignCookie(rawAdminCookie);
      if (unsigned.valid && unsigned.value) {
        const tokenHash = hashRawToken(unsigned.value);
        const [revoked] = await db
          .update(adminSessions)
          .set({revokedAt: new Date()})
          .where(and(eq(adminSessions.tokenHash, tokenHash), isNull(adminSessions.revokedAt)))
          .returning();

        if (revoked) {
          await db.insert(auditEvents).values({
            actorType: 'admin',
            actorId: revoked.userId,
            eventType: 'admin.logout.session_revoked',
            resourceId: revoked.id,
            requestId: String(req.id),
          });
        }
      }
    }

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    reply.clearCookie(ADMIN_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    return {
      requestId: req.id,
      data: {loggedOut: true, sessionRevoked: true},
    };
  });

  app.get('/v1/admin-auth/session', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    return {
      requestId: req.id,
      data: {
        authenticated: true,
        userId: admin.userId,
        email: admin.email,
        fullName: [admin.firstName, admin.lastName].filter(Boolean).join(' ') || 'Super Admin',
        role: admin.role,
        adminRole: admin.adminRole || 'super_admin',
      },
    };
  });

  app.post('/v1/admin-auth/change-password', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const body = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body);

    if (!body.success || !admin.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'New password must be at least 8 characters.', 400);
    }

    const [user] = await db.select().from(users).where(eq(users.id, admin.userId)).limit(1);
    if (!user || !user.passwordHash) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Admin record not found.', 404);
    }

    const ok = await argon2.verify(user.passwordHash, body.data.currentPassword);
    if (!ok) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Current password is incorrect.', 401);
    }

    const newHash = await argon2.hash(body.data.newPassword, {type: argon2.argon2id});
    await db
      .update(users)
      .set({passwordHash: newHash, updatedAt: new Date()})
      .where(eq(users.id, user.id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: user.id,
      eventType: 'admin.password.changed',
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {updated: true},
    };
  });

  // =========================================================================
  // 2. SUPER ADMIN TEAM MANAGEMENT (/v1/admin/team)
  // =========================================================================
  app.get('/v1/admin/team', async (req, reply) => {
    await requireAdmin(req, reply);
    const rootEmail = env.SUPER_ADMIN_EMAIL.trim().toLowerCase();

    const admins = await db
      .select()
      .from(users)
      .where(inArray(users.role, ['admin', 'super_admin']))
      .orderBy(desc(users.createdAt));

    return {
      requestId: req.id,
      data: admins.map((a) => ({
        id: a.id,
        email: a.email,
        fullName: [a.firstName, a.lastName].filter(Boolean).join(' ') || 'Admin',
        firstName: a.firstName,
        lastName: a.lastName,
        countryCode: a.countryCode,
        mobileNumber: a.mobileNumber,
        role: a.role,
        adminRole: a.adminRole || 'super_admin',
        status: a.status,
        isRootSuperAdmin: a.email.toLowerCase() === rootEmail,
        lastLoginAt: a.lastLoginAt ? a.lastLoginAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  });

  app.post('/v1/admin/team', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const parsed = createAdminTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid admin member details.';
      throw new AppError('UNSUPPORTED_FORMAT', msg, 400);
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const rawTempPassword =
      parsed.data.password && parsed.data.password.trim().length >= 8
        ? parsed.data.password.trim()
        : generateStrongTempPassword();

    const passwordHash = await argon2.hash(rawTempPassword, {type: argon2.argon2id});
    const nameParts = parsed.data.fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Admin';
    const lastName = nameParts.slice(1).join(' ') || 'User';
    const cleanMobile = parsed.data.mobileNumber.replace(/\s+/g, '');

    let createdOrPromoted;
    if (existing) {
      const [updated] = await db
        .update(users)
        .set({
          firstName,
          lastName,
          countryCode: parsed.data.countryCode,
          mobileNumber: cleanMobile,
          passwordHash,
          role: 'super_admin',
          adminRole: parsed.data.adminRole || 'super_admin',
          planId: 'BUSINESS',
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      createdOrPromoted = updated;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash,
          firstName,
          lastName,
          company: 'FileConvert Admin Team',
          countryCode: parsed.data.countryCode,
          mobileNumber: cleanMobile,
          authProvider: 'email',
          role: 'super_admin',
          adminRole: parsed.data.adminRole || 'super_admin',
          planId: 'BUSINESS',
          status: 'active',
        })
        .returning();
      createdOrPromoted = inserted;
    }

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.team_member.created',
      resourceId: createdOrPromoted.id,
      requestId: String(req.id),
    });

    if (parsed.data.sendEmail) {
      sendTransactionalEmail({
        to: createdOrPromoted.email,
        subject: 'FileConvert.app — Administrator Account Provisioned',
        html: `<p>Hello ${firstName},</p><p>An administrator account (${parsed.data.adminRole || 'super_admin'}) has been provisioned for you.</p><p><strong>Email:</strong> ${createdOrPromoted.email}<br/><strong>Temporary Password:</strong> <code>${rawTempPassword}</code></p><p>Please sign in via the administrator security portal and rotate your password immediately.</p>`,
      }).catch(() => {});
    }

    return reply.status(201).send({
      requestId: req.id,
      data: {
        id: createdOrPromoted.id,
        email: createdOrPromoted.email,
        fullName: `${firstName} ${lastName}`.trim(),
        adminRole: createdOrPromoted.adminRole || 'super_admin',
        countryCode: createdOrPromoted.countryCode,
        mobileNumber: createdOrPromoted.mobileNumber,
        generatedTempPassword: rawTempPassword,
        createdAt: createdOrPromoted.createdAt.toISOString(),
      },
    });
  });

  app.post('/v1/admin/team/:id/reset-password', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};

    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target || !isAdminRole(target.role)) {
      throw new AppError('JOB_NOT_FOUND', 'Admin team member not found.', 404);
    }

    const tempPassword = generateStrongTempPassword();
    const passwordHash = await argon2.hash(tempPassword, {type: argon2.argon2id});

    await db
      .update(users)
      .set({passwordHash, updatedAt: new Date()})
      .where(eq(users.id, target.id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.team_member.password_reset',
      resourceId: target.id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        id: target.id,
        email: target.email,
        generatedTempPassword: tempPassword,
      },
    };
  });

  app.delete('/v1/admin/team/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};
    const rootEmail = env.SUPER_ADMIN_EMAIL.trim().toLowerCase();

    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target) {
      throw new AppError('JOB_NOT_FOUND', 'Admin user not found.', 404);
    }

    if (target.email.toLowerCase() === rootEmail) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        `The primary root Super Admin (${rootEmail}) cannot be deleted or demoted.`,
        400,
      );
    }

    if (target.id === admin.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'You cannot remove your own active admin session.', 400);
    }

    await db.delete(users).where(eq(users.id, target.id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.team_member.removed',
      resourceId: target.id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {removed: true, id: target.id},
    };
  });

  // =========================================================================
  // 3. SYSTEM ANNOUNCEMENTS & EMERGENCY UPLOAD PAUSE SWITCH
  // =========================================================================
  app.get('/v1/announcements/active', async (req) => {
    const rows = await db
      .select()
      .from(systemAnnouncements)
      .where(eq(systemAnnouncements.active, true))
      .orderBy(desc(systemAnnouncements.createdAt))
      .limit(3);

    return {
      requestId: req.id,
      data: rows.map((r) => ({
        id: r.id,
        message: r.message,
        tone: r.tone,
        pauseUploads: r.pauseUploads,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });

  app.post('/v1/admin/announcements', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Enter an announcement message (3–500 chars).', 400);
    }

    // Deactivate previous active banners so only the latest banner is shown
    await db
      .update(systemAnnouncements)
      .set({active: false, updatedAt: new Date()})
      .where(eq(systemAnnouncements.active, true));

    const [created] = await db
      .insert(systemAnnouncements)
      .values({
        message: parsed.data.message,
        tone: parsed.data.tone,
        pauseUploads: parsed.data.pauseUploads,
        active: true,
        createdBy: admin.userId,
      })
      .returning();

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: parsed.data.pauseUploads
        ? 'admin.emergency.uploads_paused'
        : 'admin.announcement.published',
      resourceId: created.id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: created,
    };
  });

  app.delete('/v1/admin/announcements/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};

    await db
      .update(systemAnnouncements)
      .set({active: false, pauseUploads: false, updatedAt: new Date()})
      .where(eq(systemAnnouncements.id, id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.announcement.cleared',
      resourceId: id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {cleared: true, id},
    };
  });

  // =========================================================================
  // 4. CONTABO ENGINE BENCHMARK SELF-TEST & FORCE CLEANUP
  // =========================================================================
  app.post('/v1/admin/self-test', async (req, reply) => {
    await requireAdmin(req, reply);
    const checks: Array<{engine: string; status: 'ok' | 'unavailable'; durationMs: number; detail: string}> = [];

    // 1. Sharp / libvips check
    const t0 = Date.now();
    try {
      const buf = await sharp({
        create: {width: 32, height: 32, channels: 3, background: {r: 40, g: 90, b: 200}},
      })
        .webp()
        .toBuffer();
      checks.push({
        engine: 'Sharp / libvips (Image Engine)',
        status: buf.length > 0 ? 'ok' : 'unavailable',
        durationMs: Date.now() - t0,
        detail: `Encoded 32x32 WebP (${buf.length} bytes)`,
      });
    } catch (e) {
      checks.push({
        engine: 'Sharp / libvips (Image Engine)',
        status: 'unavailable',
        durationMs: Date.now() - t0,
        detail: e instanceof Error ? e.message : 'Failed',
      });
    }

    // 2. pdf-lib structural PDF check
    const t1 = Date.now();
    try {
      const doc = await PDFDocument.create();
      doc.addPage([200, 200]);
      const pdfBytes = await doc.save();
      checks.push({
        engine: 'pdf-lib (PDF Structural Engine)',
        status: pdfBytes.length > 0 ? 'ok' : 'unavailable',
        durationMs: Date.now() - t1,
        detail: `Generated valid PDF (${pdfBytes.length} bytes)`,
      });
    } catch (e) {
      checks.push({
        engine: 'pdf-lib (PDF Structural Engine)',
        status: 'unavailable',
        durationMs: Date.now() - t1,
        detail: e instanceof Error ? e.message : 'Failed',
      });
    }

    // 3. Poppler Utils (pdftoppm & pdftotext)
    const t2 = Date.now();
    try {
      const {stderr, stdout} = await safeExecFile('pdftoppm', ['-v'], {timeoutMs: 4_000});
      const ver = (stderr || stdout).split('\n')[0]?.trim() || 'Installed';
      checks.push({
        engine: 'Poppler Utils (pdftoppm / pdftotext)',
        status: 'ok',
        durationMs: Date.now() - t2,
        detail: ver,
      });
    } catch {
      checks.push({
        engine: 'Poppler Utils (pdftoppm / pdftotext)',
        status: 'unavailable',
        durationMs: Date.now() - t2,
        detail: 'Binary not found in PATH',
      });
    }

    // 4. Tesseract OCR & Installed Language Packs
    const t3 = Date.now();
    try {
      const {stdout} = await safeExecFile('tesseract', ['--list-langs'], {timeoutMs: 4_000});
      const langs = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.toLowerCase().startsWith('list of'));
      checks.push({
        engine: 'Tesseract OCR Engine',
        status: 'ok',
        durationMs: Date.now() - t3,
        detail: `Installed packs: ${langs.join(', ')}`,
      });
    } catch {
      checks.push({
        engine: 'Tesseract OCR Engine',
        status: 'unavailable',
        durationMs: Date.now() - t3,
        detail: 'Tesseract binary not installed',
      });
    }

    // 5. qpdf Encryption & Recovery Engine
    const t4 = Date.now();
    try {
      const {stdout} = await safeExecFile('qpdf', ['--version'], {timeoutMs: 4_000});
      checks.push({
        engine: 'qpdf (PDF Encryption & Repair)',
        status: 'ok',
        durationMs: Date.now() - t4,
        detail: stdout.split('\n')[0]?.trim() || 'Installed',
      });
    } catch {
      checks.push({
        engine: 'qpdf (PDF Encryption & Repair)',
        status: 'unavailable',
        durationMs: Date.now() - t4,
        detail: 'qpdf binary not installed',
      });
    }

    // 6. Temporary workspace disk write/delete check
    const t5 = Date.now();
    try {
      await fs.mkdir(env.JOB_TEMP_DIR, {recursive: true});
      const probeFile = path.join(env.JOB_TEMP_DIR, `probe_${Date.now()}.tmp`);
      await fs.writeFile(probeFile, 'ok');
      await fs.rm(probeFile, {force: true});
      checks.push({
        engine: 'Isolated Temporary Workspace (/tmp)',
        status: 'ok',
        durationMs: Date.now() - t5,
        detail: `Writable & clean (${env.JOB_TEMP_DIR})`,
      });
    } catch (e) {
      checks.push({
        engine: 'Isolated Temporary Workspace (/tmp)',
        status: 'unavailable',
        durationMs: Date.now() - t5,
        detail: e instanceof Error ? e.message : 'Not writable',
      });
    }

    return {
      requestId: req.id,
      data: {
        timestamp: new Date().toISOString(),
        checks,
      },
    };
  });

  app.post('/v1/admin/compatibility-benchmark', async (req, reply) => {
    await requireAdmin(req, reply);
    const results: Array<{
      suite: string;
      status: 'passed' | 'failed';
      wallMs: number;
      cpuMs: number;
      detail: string;
    }> = [];

    // 1. Multi-Sample AVIF Compatibility (RGB + Alpha + Odd Width)
    const t0 = performance.now();
    const cpu0 = process.cpuUsage();
    try {
      const avifRgb = await sharp({
        create: {width: 120, height: 80, channels: 3, background: {r: 200, g: 50, b: 50}},
      })
        .avif()
        .toBuffer();
      const avifAlpha = await sharp({
        create: {width: 64, height: 64, channels: 4, background: {r: 20, g: 120, b: 220, alpha: 0.5}},
      })
        .avif()
        .toBuffer();

      const outJpg = await sharp(avifRgb).flatten({background: '#FFFFFF'}).jpeg().toBuffer();
      const outPng = await sharp(avifAlpha).png().toBuffer();
      const m1 = await sharp(outJpg).metadata();
      const m2 = await sharp(outPng).metadata();

      const cpuDiff = process.cpuUsage(cpu0);
      results.push({
        suite: 'AVIF Multi-Sample Matrix (RGB -> JPG & Alpha -> PNG)',
        status: m1.width === 120 && m2.width === 64 ? 'passed' : 'failed',
        wallMs: Math.round(performance.now() - t0),
        cpuMs: Math.round((cpuDiff.user + cpuDiff.system) / 1000),
        detail: `Verified RGB (${outJpg.length}B) & Alpha (${outPng.length}B) readability`,
      });
    } catch (e) {
      results.push({
        suite: 'AVIF Multi-Sample Matrix (RGB -> JPG & Alpha -> PNG)',
        status: 'failed',
        wallMs: Math.round(performance.now() - t0),
        cpuMs: 0,
        detail: e instanceof Error ? e.message : 'Failed',
      });
    }

    // 2. SVG Sanitization & Vector Rasterization Benchmark
    const t1 = performance.now();
    const cpu1 = process.cpuUsage();
    try {
      const svgBuf = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#0d9488"/></svg>',
      );
      const pngOut = await sharp(svgBuf).resize({width: 512}).png().toBuffer();
      const meta = await sharp(pngOut).metadata();
      const cpuDiff = process.cpuUsage(cpu1);
      results.push({
        suite: 'SVG Vector Rasterization & Output Readability (512w)',
        status: meta.width === 512 ? 'passed' : 'failed',
        wallMs: Math.round(performance.now() - t1),
        cpuMs: Math.round((cpuDiff.user + cpuDiff.system) / 1000),
        detail: `Rendered ${meta.width}x${meta.height} PNG (${pngOut.length}B)`,
      });
    } catch (e) {
      results.push({
        suite: 'SVG Vector Rasterization & Output Readability (512w)',
        status: 'failed',
        wallMs: Math.round(performance.now() - t1),
        cpuMs: 0,
        detail: e instanceof Error ? e.message : 'Failed',
      });
    }

    // 3. Multi-Page PDF Assembly, Form Flattening & Readability Check
    const t2 = performance.now();
    const cpu2 = process.cpuUsage();
    try {
      const pdfDoc = await PDFDocument.create();
      pdfDoc.addPage([612, 792]);
      pdfDoc.addPage([612, 792]);
      const saved = await pdfDoc.save({useObjectStreams: true});
      const reloaded = await PDFDocument.load(saved);
      const cpuDiff = process.cpuUsage(cpu2);
      results.push({
        suite: 'Multi-Page PDF Structural Build & Re-Parse Integrity',
        status: reloaded.getPageCount() === 2 ? 'passed' : 'failed',
        wallMs: Math.round(performance.now() - t2),
        cpuMs: Math.round((cpuDiff.user + cpuDiff.system) / 1000),
        detail: `Verified ${reloaded.getPageCount()} pages (${saved.length}B)`,
      });
    } catch (e) {
      results.push({
        suite: 'Multi-Page PDF Structural Build & Re-Parse Integrity',
        status: 'failed',
        wallMs: Math.round(performance.now() - t2),
        cpuMs: 0,
        detail: e instanceof Error ? e.message : 'Failed',
      });
    }

    return {
      requestId: req.id,
      data: {
        timestamp: new Date().toISOString(),
        results,
      },
    };
  });

  app.post('/v1/admin/force-cleanup', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const res = await runOneHourExpiryCleanup(new Date());

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.storage.force_cleanup',
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: res,
    };
  });

  // =========================================================================
  // 5. CUSTOMER WORKSPACE (FAVORITES, PRESETS, SUPPORT & SECTION 11.1 BILLING)
  // =========================================================================
  app.get('/v1/workspace/favorites', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const rows = await db
      .select()
      .from(favorites)
      .where(eq(favorites.ownerKey, actor.ownerKey))
      .orderBy(desc(favorites.createdAt));

    return {
      requestId: req.id,
      data: rows.map((r) => ({
        id: r.id,
        toolId: r.toolId,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });

  app.post('/v1/workspace/favorites', async (req, reply) => {
    const parsed = favoriteBodySchema.safeParse(req.body);
    if (!parsed.success || !BACKEND_TOOLS[parsed.data.toolId]) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid toolId for favorite.', 400);
    }

    const actor = await requireActor(req, reply);
    const [inserted] = await db
      .insert(favorites)
      .values({
        ownerKey: actor.ownerKey,
        toolId: parsed.data.toolId,
      })
      .onConflictDoUpdate({
        target: [favorites.ownerKey, favorites.toolId],
        set: {createdAt: new Date()},
      })
      .returning();

    return {
      requestId: req.id,
      data: {
        id: inserted.id,
        toolId: inserted.toolId,
        createdAt: inserted.createdAt.toISOString(),
      },
    };
  });

  app.delete('/v1/workspace/favorites/:toolId', async (req, reply) => {
    const {toolId} = req.params as {toolId: string};
    const actor = await requireActor(req, reply);

    await db
      .delete(favorites)
      .where(and(eq(favorites.ownerKey, actor.ownerKey), eq(favorites.toolId, toolId)));

    return {
      requestId: req.id,
      data: {removed: true, toolId},
    };
  });

  app.get('/v1/workspace/presets', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const rows = await db
      .select()
      .from(savedPresets)
      .where(eq(savedPresets.ownerKey, actor.ownerKey))
      .orderBy(desc(savedPresets.createdAt))
      .limit(30);

    return {
      requestId: req.id,
      data: rows.map((r) => ({
        id: r.id,
        name: r.name,
        toolId: r.toolId,
        settings: r.settings,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });

  app.post('/v1/workspace/presets', async (req, reply) => {
    const parsed = presetBodySchema.safeParse(req.body);
    if (!parsed.success || !BACKEND_TOOLS[parsed.data.toolId]) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid preset payload.', 400);
    }

    const actor = await requireActor(req, reply);
    const cleanSettings = {...parsed.data.settings};
    delete cleanSettings.pdfPassword;

    const [created] = await db
      .insert(savedPresets)
      .values({
        ownerKey: actor.ownerKey,
        name: parsed.data.name.trim(),
        toolId: parsed.data.toolId,
        settings: cleanSettings,
      })
      .returning();

    return {
      requestId: req.id,
      data: {
        id: created.id,
        name: created.name,
        toolId: created.toolId,
        settings: created.settings,
        createdAt: created.createdAt.toISOString(),
      },
    };
  });

  app.delete('/v1/workspace/presets/:id', async (req, reply) => {
    const {id} = req.params as {id: string};
    const actor = await requireActor(req, reply);

    await db
      .delete(savedPresets)
      .where(and(eq(savedPresets.id, id), eq(savedPresets.ownerKey, actor.ownerKey)));

    return {
      requestId: req.id,
      data: {removed: true, id},
    };
  });

  // Public Centralized Plans Endpoint (Single Source of Truth for /pricing & /app/billing)
  app.get('/v1/plans', async (req) => {
    const {getAllCentralizedPlans} = await import('../../services/entitlementService.js');
    const plans = await getAllCentralizedPlans();
    return {
      requestId: req.id,
      data: plans.map((p) => ({
        ...p,
        monthlyPriceUsd: Number((p.monthlyPriceCents / 100).toFixed(2)),
        annualPriceUsd: Number((p.annualPriceCents / 100).toFixed(2)),
        maxFileMB: Math.round(p.maxFileBytes / (1024 * 1024)),
        maxBatchMB: Math.round(p.maxBatchTotalBytes / (1024 * 1024)),
      })),
    };
  });

  // Section 11.1 Complete Billing, Subscription & Usage-Unit Ledger Overview
  app.get('/v1/billing/overview', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const {getActorUsageSummary} = await import('../../services/usageService.js');
    const {getAllCentralizedPlans} = await import('../../services/entitlementService.js');

    const [usageSummary, allPlans] = await Promise.all([
      getActorUsageSummary(actor),
      getAllCentralizedPlans(),
    ]);

    const ledgerRows = await db
      .select()
      .from(usageLedger)
      .where(eq(usageLedger.ownerKey, actor.ownerKey))
      .orderBy(desc(usageLedger.createdAt))
      .limit(30);

    let subRecord = null;
    let userInvoices: Array<typeof invoices.$inferSelect> = [];

    if (actor.actorType === 'user' && actor.userId) {
      const [sub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, actor.userId))
        .orderBy(desc(subscriptions.createdAt))
        .limit(1);
      subRecord = sub || null;

      userInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.userId, actor.userId))
        .orderBy(desc(invoices.createdAt))
        .limit(25);
    }

    return {
      requestId: req.id,
      data: {
        planId: actor.planId,
        dailyJobsLimit: usageSummary.dailyJobsLimit,
        jobsUsed: usageSummary.jobsUsed,
        unitsUsed: usageSummary.unitsUsed,
        dailyUnitsLimit: usageSummary.dailyUnitsLimit,
        unitsRemaining: usageSummary.unitsRemaining,
        maxFileBytes: usageSummary.maxFileBytes,
        concurrencyLimit: usageSummary.concurrencyLimit,
        resetAt: usageSummary.resetAt,
        plans: allPlans.map((p) => ({
          ...p,
          monthlyPriceUsd: Number((p.monthlyPriceCents / 100).toFixed(2)),
          annualPriceUsd: Number((p.annualPriceCents / 100).toFixed(2)),
          maxFileMB: Math.round(p.maxFileBytes / (1024 * 1024)),
        })),
        subscription: subRecord
          ? {
              id: subRecord.id,
              planId: subRecord.planId,
              status: subRecord.status,
              billingPeriod: subRecord.billingPeriod,
              cancelAtPeriodEnd: subRecord.cancelAtPeriodEnd,
              lastPaymentError: subRecord.lastPaymentError,
              renewsAt: subRecord.renewsAt ? subRecord.renewsAt.toISOString() : null,
            }
          : null,
        invoices: userInvoices.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          planId: inv.planId,
          billingPeriod: inv.billingPeriod,
          amountUsd: (inv.amountCents / 100).toFixed(2),
          currency: inv.currency,
          status: inv.status,
          periodStart: inv.periodStart.toISOString(),
          periodEnd: inv.periodEnd.toISOString(),
          createdAt: inv.createdAt.toISOString(),
        })),
        ledger: ledgerRows.map((l) => ({
          id: l.id,
          jobId: l.jobId,
          unitsReserved: l.unitsReserved,
          bytesReserved: l.bytesReserved,
          status: l.status,
          createdAt: l.createdAt.toISOString(),
        })),
      },
    };
  });

  // Checkout, Upgrade & Downgrade Subscription Plan
  app.post('/v1/billing/subscribe', async (req) => {
    const actor = await resolveOptionalActor(req);
    if (!actor || actor.actorType !== 'user' || !actor.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Please sign in to subscribe or change your plan.', 401);
    }

    const parsed = subscribePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid plan selection.', 400);
    }

    const {getAllCentralizedPlans} = await import('../../services/entitlementService.js');
    const plans = await getAllCentralizedPlans();
    const targetPlan = plans.find((p) => p.planId === parsed.data.planId);
    if (!targetPlan) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Selected plan was not found.', 404);
    }

    const amountCents =
      parsed.data.billingPeriod === 'annual'
        ? targetPlan.annualPriceCents
        : targetPlan.monthlyPriceCents;

    const now = new Date();
    const renewsAt = new Date(
      now.getTime() + (parsed.data.billingPeriod === 'annual' ? 365 : 30) * 24 * 60 * 60 * 1000,
    );

    const previousPlanId = actor.planId;
    await db
      .update(users)
      .set({planId: parsed.data.planId, updatedAt: now})
      .where(eq(users.id, actor.userId));

    const [sub] = await db
      .insert(subscriptions)
      .values({
        userId: actor.userId,
        provider: 'fileconvert_billing',
        providerCustomerId: `cus_${actor.userId.slice(0, 8)}`,
        providerSubscriptionId: `sub_${Date.now().toString(36)}`,
        planId: parsed.data.planId,
        status: 'active',
        billingPeriod: parsed.data.billingPeriod,
        cancelAtPeriodEnd: false,
        lastPaymentError: null,
        renewsAt,
      })
      .returning();

    const invoiceNum = `INV-${now.getUTCFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    if (amountCents > 0) {
      await db.insert(invoices).values({
        invoiceNumber: invoiceNum,
        userId: actor.userId,
        planId: parsed.data.planId,
        billingPeriod: parsed.data.billingPeriod,
        amountCents,
        currency: 'USD',
        status: 'paid',
        periodStart: now,
        periodEnd: renewsAt,
      });
    }

    await db.insert(billingEvents).values({
      providerEventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      provider: 'fileconvert_billing',
      eventType:
        previousPlanId === parsed.data.planId
          ? 'subscription.renewed'
          : 'subscription.plan_changed',
      userId: actor.userId,
      payload: {
        previousPlanId,
        newPlanId: parsed.data.planId,
        billingPeriod: parsed.data.billingPeriod,
        amountCents,
      },
    });

    return {
      requestId: req.id,
      data: {
        planId: parsed.data.planId,
        subscriptionId: sub.id,
        status: sub.status,
        invoiceNumber: amountCents > 0 ? invoiceNum : null,
        renewsAt: renewsAt.toISOString(),
      },
    };
  });

  // Cancel Subscription (End of Billing Period or Immediate Downgrade to Free)
  app.post('/v1/billing/cancel', async (req) => {
    const actor = await resolveOptionalActor(req);
    if (!actor || actor.actorType !== 'user' || !actor.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Please sign in to manage your subscription.', 401);
    }

    const body = z
      .object({immediate: z.boolean().optional().default(false)})
      .safeParse(req.body || {});
    const immediate = body.success ? body.data.immediate : false;

    const [activeSub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, actor.userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    if (!activeSub) {
      throw new AppError('JOB_NOT_FOUND', 'No active subscription found to cancel.', 404);
    }

    const now = new Date();
    if (immediate) {
      await db
        .update(subscriptions)
        .set({status: 'cancelled', cancelAtPeriodEnd: false, updatedAt: now})
        .where(eq(subscriptions.id, activeSub.id));

      await db
        .update(users)
        .set({planId: 'FREE', updatedAt: now})
        .where(eq(users.id, actor.userId));
    } else {
      await db
        .update(subscriptions)
        .set({cancelAtPeriodEnd: true, updatedAt: now})
        .where(eq(subscriptions.id, activeSub.id));
    }

    await db.insert(billingEvents).values({
      providerEventId: `evt_cancel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      provider: 'fileconvert_billing',
      eventType: immediate ? 'subscription.cancelled_immediately' : 'subscription.cancel_scheduled',
      userId: actor.userId,
      payload: {subscriptionId: activeSub.id, immediate},
    });

    return {
      requestId: req.id,
      data: {
        cancelled: true,
        immediate,
        status: immediate ? 'cancelled' : activeSub.status,
        cancelAtPeriodEnd: !immediate,
      },
    };
  });

  // Reactivate a Scheduled-to-Cancel Subscription
  app.post('/v1/billing/reactivate', async (req) => {
    const actor = await resolveOptionalActor(req);
    if (!actor || actor.actorType !== 'user' || !actor.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Please sign in to reactivate your subscription.', 401);
    }

    const [activeSub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, actor.userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    if (!activeSub) {
      throw new AppError('JOB_NOT_FOUND', 'No subscription found to reactivate.', 404);
    }

    const now = new Date();
    await db
      .update(subscriptions)
      .set({
        status: 'active',
        cancelAtPeriodEnd: false,
        lastPaymentError: null,
        updatedAt: now,
      })
      .where(eq(subscriptions.id, activeSub.id));

    await db
      .update(users)
      .set({planId: activeSub.planId, updatedAt: now})
      .where(eq(users.id, actor.userId));

    return {
      requestId: req.id,
      data: {
        reactivated: true,
        planId: activeSub.planId,
        status: 'active',
      },
    };
  });

  // Payment Renewal & Failure Handling Webhook / Simulator
  app.post('/v1/billing/simulate-renewal', async (req) => {
    const actor = await resolveOptionalActor(req);
    if (!actor || actor.actorType !== 'user' || !actor.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Sign in required.', 401);
    }

    const body = z
      .object({outcome: z.enum(['paid', 'payment_failed'])})
      .safeParse(req.body);
    if (!body.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Specify outcome: paid or payment_failed.', 400);
    }

    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, actor.userId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    if (!sub) {
      throw new AppError('JOB_NOT_FOUND', 'Select a paid plan first before testing renewal.', 404);
    }

    const {getAllCentralizedPlans} = await import('../../services/entitlementService.js');
    const plans = await getAllCentralizedPlans();
    const planObj = plans.find((p) => p.planId === sub.planId) || plans[0];
    const amountCents =
      sub.billingPeriod === 'annual' ? planObj.annualPriceCents : planObj.monthlyPriceCents;
    const now = new Date();
    const nextRenewal = new Date(
      now.getTime() + (sub.billingPeriod === 'annual' ? 365 : 30) * 24 * 60 * 60 * 1000,
    );
    const invoiceNum = `INV-${now.getUTCFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    if (body.data.outcome === 'payment_failed') {
      await db
        .update(subscriptions)
        .set({
          status: 'past_due',
          lastPaymentError: 'Card declined by issuing bank (insufficient funds or expired card).',
          updatedAt: now,
        })
        .where(eq(subscriptions.id, sub.id));

      await db.insert(invoices).values({
        invoiceNumber: invoiceNum,
        userId: actor.userId,
        planId: sub.planId,
        billingPeriod: sub.billingPeriod,
        amountCents,
        currency: 'USD',
        status: 'past_due',
        periodStart: now,
        periodEnd: nextRenewal,
      });

      return {
        requestId: req.id,
        data: {
          status: 'past_due',
          invoiceNumber: invoiceNum,
          message: 'Payment renewal failed. Subscription marked past_due.',
        },
      };
    }

    // Renewal succeeded
    await db
      .update(subscriptions)
      .set({
        status: 'active',
        lastPaymentError: null,
        renewsAt: nextRenewal,
        updatedAt: now,
      })
      .where(eq(subscriptions.id, sub.id));

    await db.insert(invoices).values({
      invoiceNumber: invoiceNum,
      userId: actor.userId,
      planId: sub.planId,
      billingPeriod: sub.billingPeriod,
      amountCents,
      currency: 'USD',
      status: 'paid',
      periodStart: now,
      periodEnd: nextRenewal,
    });

    return {
      requestId: req.id,
      data: {
        status: 'active',
        invoiceNumber: invoiceNum,
        renewsAt: nextRenewal.toISOString(),
        message: 'Subscription renewed and receipt issued.',
      },
    };
  });

  app.post('/v1/support/tickets', async (req, reply) => {
    const parsed = supportTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'Please provide a valid issue category and a description of at least 10 characters.',
        400,
      );
    }

    const actor = await requireActor(req, reply);
    const contactEmail = (parsed.data.email || actor.email || '').trim() || null;

    const [ticket] = await db
      .insert(supportTickets)
      .values({
        ownerKey: actor.ownerKey,
        email: contactEmail,
        topic: parsed.data.topic,
        jobId: parsed.data.jobId?.trim() || null,
        message: parsed.data.message.trim(),
        status: 'open',
      })
      .returning();

    return reply.status(201).send({
      requestId: req.id,
      data: {
        ticketId: ticket.id,
        topic: ticket.topic,
        status: ticket.status,
        createdAt: ticket.createdAt.toISOString(),
      },
    });
  });

  app.get('/v1/support/tickets', async (req, reply) => {
    const actor = await requireActor(req, reply);
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.ownerKey, actor.ownerKey))
      .orderBy(desc(supportTickets.createdAt))
      .limit(10);

    return {
      requestId: req.id,
      data: rows.map((t) => ({
        ticketId: t.id,
        topic: t.topic,
        jobId: t.jobId,
        message: t.message,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  });

  // =========================================================================
  // 6. FULL ADMIN OVERVIEW & TELEMETRY (/v1/admin/overview)
  // =========================================================================
  app.get('/v1/admin/overview', async (req, reply) => {
    await requireAdmin(req, reply);

    const storedOverrides = await db.select().from(toolOverrides);
    const overrideMap = new Map(storedOverrides.map((o) => [o.toolId, o]));
    for (const ov of storedOverrides) {
      setRuntimeToolOverride(ov.toolId, {
        enabled: ov.enabled,
        maxFileBytesOverride: ov.maxFileBytesOverride,
      });
    }

    const [userCountRow] = await db.select({count: sql<number>`count(*)::int`}).from(users);
    const [jobCountRow] = await db.select({count: sql<number>`count(*)::int`}).from(jobs);
    const [completedCountRow] = await db
      .select({count: sql<number>`count(*)::int`})
      .from(jobs)
      .where(eq(jobs.status, 'completed'));
    const [failedCountRow] = await db
      .select({count: sql<number>`count(*)::int`})
      .from(jobs)
      .where(eq(jobs.status, 'failed'));
    const [ticketCountRow] = await db
      .select({count: sql<number>`count(*)::int`})
      .from(supportTickets)
      .where(eq(supportTickets.status, 'open'));

    const [queuedJobsRow] = await db
      .select({count: sql<number>`count(*)::int`})
      .from(jobs)
      .where(inArray(jobs.status, ['queued', 'processing']));

    const [suspendedUsersRow] = await db
      .select({count: sql<number>`count(*)::int`})
      .from(users)
      .where(eq(users.status, 'suspended'));

    // R2 / Object Storage Monitoring (active un-deleted objects & bytes + overdue cleanup count)
    const [r2UploadsRow] = await db
      .select({
        count: sql<number>`count(*)::int`,
        bytes: sql<number>`coalesce(sum(${uploads.sizeBytes}), 0)::bigint`,
        overdue: sql<number>`count(*) filter (where ${uploads.expiresAt} <= now())::int`,
      })
      .from(uploads)
      .where(isNull(uploads.deletedAt));

    const [r2OutputsRow] = await db
      .select({
        count: sql<number>`count(*)::int`,
        bytes: sql<number>`coalesce(sum(${jobOutputs.sizeBytes}), 0)::bigint`,
      })
      .from(jobOutputs)
      .where(isNull(jobOutputs.deletedAt));

    // Subscriptions & Revenue Analytics (MRR & Total Collected)
    const activeSubs = await db
      .select({
        id: subscriptions.id,
        userId: subscriptions.userId,
        email: users.email,
        planId: subscriptions.planId,
        status: subscriptions.status,
        billingPeriod: subscriptions.billingPeriod,
        cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
        renewsAt: subscriptions.renewsAt,
        createdAt: subscriptions.createdAt,
      })
      .from(subscriptions)
      .innerJoin(users, eq(subscriptions.userId, users.id))
      .orderBy(desc(subscriptions.createdAt))
      .limit(50);

    const [revRow] = await db
      .select({
        totalCollectedCents: sql<number>`coalesce(sum(${invoices.amountCents}) filter (where ${invoices.status} = 'paid'), 0)::int`,
        pastDueCents: sql<number>`coalesce(sum(${invoices.amountCents}) filter (where ${invoices.status} = 'past_due'), 0)::int`,
      })
      .from(invoices);

    const allPlansRows = await db.select().from(planConfigs);
    const planPriceMap = new Map(allPlansRows.map((p) => [p.planId, p]));

    let mrrCents = 0;
    for (const s of activeSubs) {
      if (s.status === 'active') {
        const pc = planPriceMap.get(s.planId);
        if (pc) {
          mrrCents +=
            s.billingPeriod === 'annual'
              ? Math.round(pc.annualPriceCents / 12)
              : pc.monthlyPriceCents;
        }
      }
    }

    // Contabo Host Disk Free Space Check (`df -k`)
    let diskFreeGB = 0;
    let diskTotalGB = 0;
    try {
      const {stdout} = await safeExecFile('df', ['-k', env.JOB_TEMP_DIR], {timeoutMs: 2_000});
      const dfLines = stdout.trim().split(/\r?\n/);
      const cols = dfLines[dfLines.length - 1]?.trim().split(/\s+/) || [];
      if (cols.length >= 4) {
        diskTotalGB = Math.round((Number(cols[1]) / (1024 * 1024)) * 10) / 10;
        diskFreeGB = Math.round((Number(cols[3]) / (1024 * 1024)) * 10) / 10;
      }
    } catch {
      diskFreeGB = 0;
    }

    const cpuCores = Math.max(1, os.cpus().length);
    const cpuLoadPct = Math.min(100, Math.round((os.loadavg()[0] / cpuCores) * 100));

    // Per-tool performance aggregation
    const perToolStats = await db
      .select({
        toolId: jobs.toolId,
        totalJobs: sql<number>`count(*)::int`,
        completedJobs: sql<number>`count(*) filter (where ${jobs.status} = 'completed')::int`,
        failedJobs: sql<number>`count(*) filter (where ${jobs.status} = 'failed')::int`,
        avgDurationMs: sql<number>`coalesce(round(avg(${jobs.processingDurationMs})), 0)::int`,
        totalBytes: sql<number>`coalesce(sum(${jobs.originalTotalBytes}), 0)::bigint`,
      })
      .from(jobs)
      .groupBy(jobs.toolId);

    const toolStatMap = new Map(perToolStats.map((s) => [s.toolId, s]));

    const recentUsers = await db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        mobileNumber: users.mobileNumber,
        countryCode: users.countryCode,
        role: users.role,
        planId: users.planId,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200);

    const recentJobs = await db
      .select({
        id: jobs.id,
        toolId: jobs.toolId,
        status: jobs.status,
        stage: jobs.stage,
        originalTotalBytes: jobs.originalTotalBytes,
        processingDurationMs: jobs.processingDurationMs,
        errorCode: jobs.errorCode,
        createdAt: jobs.createdAt,
        expiresAt: jobs.expiresAt,
      })
      .from(jobs)
      .orderBy(desc(jobs.createdAt))
      .limit(25);

    const recentTickets = await db
      .select()
      .from(supportTickets)
      .orderBy(desc(supportTickets.createdAt))
      .limit(25);

    const recentAudits = await db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(200);

    const activeAnnouncements = await db
      .select()
      .from(systemAnnouncements)
      .where(eq(systemAnnouncements.active, true))
      .orderBy(desc(systemAnnouncements.createdAt));

    const toolsRegistry = Object.values(BACKEND_TOOLS).map((t) => {
      const activeSpec = getActiveToolSpec(t.toolId);
      const st = toolStatMap.get(t.toolId);
      const ov = overrideMap.get(t.toolId);
      const maxMB = ov?.maxFileBytesOverride
        ? Math.round(ov.maxFileBytesOverride / (1024 * 1024))
        : Math.round(t.maxFileBytes / (1024 * 1024));

      return {
        toolId: t.toolId,
        title: t.title,
        category: t.category,
        enabled: Boolean(activeSpec),
        minPlanId: ov?.minPlanId || 'FREE',
        unitCost: ov?.unitCost || (t.isOcr || t.category === 'documents' ? 2 : 1),
        requiresFeatureFlag: t.requiresFeatureFlag || null,
        maxFileMB: maxMB,
        maxPages: t.maxPages ?? null,
        totalJobs: st?.totalJobs ?? 0,
        completedJobs: st?.completedJobs ?? 0,
        failedJobs: st?.failedJobs ?? 0,
        avgDurationMs: st?.avgDurationMs ?? 0,
        totalBytes: Number(st?.totalBytes ?? 0),
      };
    });

    const totalJobs = jobCountRow?.count ?? 0;
    const completedJobs = completedCountRow?.count ?? 0;
    const failedJobs = failedCountRow?.count ?? 0;
    const successRatePct =
      totalJobs > 0 ? Math.round((completedJobs / Math.max(1, completedJobs + failedJobs)) * 100) : 100;

    return {
      requestId: req.id,
      data: {
        stats: {
          totalUsers: userCountRow?.count ?? 0,
          suspendedUsers: suspendedUsersRow?.count ?? 0,
          totalJobs,
          completedJobs,
          failedJobs,
          queuedJobs: queuedJobsRow?.count ?? 0,
          successRatePct,
          openTickets: ticketCountRow?.count ?? 0,
          totalTools: toolsRegistry.length,
          activeTools: toolsRegistry.filter((t) => t.enabled).length,
          hostCpuCores: cpuCores,
          hostCpuLoadPct: cpuLoadPct,
          hostMemoryFreeMB: Math.round(os.freemem() / (1024 * 1024)),
          hostMemoryTotalMB: Math.round(os.totalmem() / (1024 * 1024)),
          hostDiskFreeGB: diskFreeGB,
          hostDiskTotalGB: diskTotalGB,
          hostUptimeMinutes: Math.round(process.uptime() / 60),
          r2ActiveObjectsCount: (r2UploadsRow?.count ?? 0) + (r2OutputsRow?.count ?? 0),
          r2ActiveStorageMB:
            Math.round(((Number(r2UploadsRow?.bytes ?? 0) + Number(r2OutputsRow?.bytes ?? 0)) / (1024 * 1024)) * 10) / 10,
          r2OverdueCleanupCount: r2UploadsRow?.overdue ?? 0,
          mrrUsd: (mrrCents / 100).toFixed(2),
          arrUsd: ((mrrCents * 12) / 100).toFixed(2),
          totalRevenueUsd: ((revRow?.totalCollectedCents ?? 0) / 100).toFixed(2),
          pastDueRevenueUsd: ((revRow?.pastDueCents ?? 0) / 100).toFixed(2),
          activeSubscriptionsCount: activeSubs.filter((s) => s.status === 'active').length,
        },
        plans: allPlansRows.map((p) => ({
          planId: p.planId,
          name: p.name,
          monthlyPriceUsd: Number((p.monthlyPriceCents / 100).toFixed(2)),
          annualPriceUsd: Number((p.annualPriceCents / 100).toFixed(2)),
          dailyJobsLimit: p.dailyJobsLimit,
          dailyUnitsLimit: p.dailyUnitsLimit,
          maxFileMB: Math.round(Number(p.maxFileBytes) / (1024 * 1024)),
          maxPdfPages: p.maxPdfPages,
          ocrMaxPages: p.ocrMaxPages,
          concurrencyLimit: p.concurrencyLimit,
        })),
        subscriptions: activeSubs.map((s) => ({
          ...s,
          renewsAt: s.renewsAt ? s.renewsAt.toISOString() : null,
          createdAt: s.createdAt.toISOString(),
        })),
        featureFlags: {
          ENABLE_SEARCHABLE_PDF: env.ENABLE_SEARCHABLE_PDF,
          ENABLE_HEIC_SUPPORT: env.ENABLE_HEIC_SUPPORT,
          BYPASS_QUOTA_FOR_DEV: env.BYPASS_QUOTA_FOR_DEV,
          WORKER_CONCURRENCY: env.WORKER_CONCURRENCY,
        },
        announcements: activeAnnouncements.map((a) => ({
          id: a.id,
          message: a.message,
          tone: a.tone,
          pauseUploads: a.pauseUploads,
          createdAt: a.createdAt.toISOString(),
        })),
        users: recentUsers.map((u) => ({
          ...u,
          fullName: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'User',
          createdAt: u.createdAt.toISOString(),
        })),
        jobs: recentJobs.map((j) => ({
          ...j,
          createdAt: j.createdAt.toISOString(),
          expiresAt: j.expiresAt.toISOString(),
        })),
        tickets: recentTickets.map((t) => ({
          ticketId: t.id,
          email: t.email,
          topic: t.topic,
          jobId: t.jobId,
          message: t.message,
          status: t.status,
          createdAt: t.createdAt.toISOString(),
        })),
        auditEvents: recentAudits.map((a) => ({
          id: a.id,
          actorType: a.actorType,
          actorId: a.actorId,
          eventType: a.eventType,
          resourceId: a.resourceId,
          createdAt: a.createdAt.toISOString(),
        })),
        tools: toolsRegistry,
      },
    };
  });

  app.patch('/v1/admin/users/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};
    const parsed = adminUserUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid user update payload.', 400);
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.role ? {role: parsed.data.role} : {}),
        ...(parsed.data.planId ? {planId: parsed.data.planId} : {}),
        ...(parsed.data.status ? {status: parsed.data.status} : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    if (!updated) {
      throw new AppError('JOB_NOT_FOUND', 'User not found.', 404);
    }

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.user.updated',
      resourceId: updated.id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        id: updated.id,
        email: updated.email,
        role: updated.role,
        planId: updated.planId,
        status: updated.status,
      },
    };
  });

  app.patch('/v1/admin/tickets/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};
    const parsed = adminTicketUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid ticket status.', 400);
    }

    const [updated] = await db
      .update(supportTickets)
      .set({status: parsed.data.status, updatedAt: new Date()})
      .where(eq(supportTickets.id, id))
      .returning();

    if (!updated) {
      throw new AppError('JOB_NOT_FOUND', 'Support ticket not found.', 404);
    }

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.ticket.updated',
      resourceId: updated.id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        ticketId: updated.id,
        status: updated.status,
      },
    };
  });

  const toolToggleSchema = z.object({
    enabled: z.boolean(),
    maxFileMB: z.number().int().min(1).max(200).optional(),
    minPlanId: z.enum(['FREE', 'STARTER', 'PRO', 'BUSINESS']).optional(),
    unitCost: z.number().int().min(1).max(10).optional(),
  });

  app.patch('/v1/admin/tools/:toolId', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {toolId} = req.params as {toolId: string};
    if (!BACKEND_TOOLS[toolId]) {
      throw new AppError('JOB_NOT_FOUND', `Tool "${toolId}" does not exist.`, 404);
    }

    const parsed = toolToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid tool override payload.', 400);
    }

    const maxBytes = parsed.data.maxFileMB ? parsed.data.maxFileMB * 1024 * 1024 : null;

    await db
      .insert(toolOverrides)
      .values({
        toolId,
        enabled: parsed.data.enabled,
        minPlanId: parsed.data.minPlanId || 'FREE',
        unitCost: parsed.data.unitCost || 1,
        maxFileBytesOverride: maxBytes,
        updatedBy: admin.userId,
      })
      .onConflictDoUpdate({
        target: [toolOverrides.toolId],
        set: {
          enabled: parsed.data.enabled,
          ...(parsed.data.minPlanId ? {minPlanId: parsed.data.minPlanId} : {}),
          ...(parsed.data.unitCost ? {unitCost: parsed.data.unitCost} : {}),
          ...(maxBytes !== null ? {maxFileBytesOverride: maxBytes} : {}),
          updatedBy: admin.userId,
          updatedAt: new Date(),
        },
      });

    setRuntimeToolOverride(toolId, {
      enabled: parsed.data.enabled,
      maxFileBytesOverride: maxBytes,
    });

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: parsed.data.enabled ? 'admin.tool.enabled' : 'admin.tool.disabled',
      resourceId: toolId,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        toolId,
        enabled: parsed.data.enabled,
        ...(parsed.data.maxFileMB ? {maxFileMB: parsed.data.maxFileMB} : {}),
        ...(parsed.data.minPlanId ? {minPlanId: parsed.data.minPlanId} : {}),
        ...(parsed.data.unitCost ? {unitCost: parsed.data.unitCost} : {}),
      },
    };
  });

  // Admin Control Over Centralized Plan Pricing & Entitlements
  const planUpdateSchema = z.object({
    monthlyPriceUsd: z.number().min(0).max(9999),
    annualPriceUsd: z.number().min(0).max(99999),
    dailyJobsLimit: z.number().int().min(1).max(100000),
    dailyUnitsLimit: z.number().int().min(1).max(100000),
    maxFileMB: z.number().int().min(1).max(500),
    maxPdfPages: z.number().int().min(1).max(2000),
    ocrMaxPages: z.number().int().min(1).max(500),
    concurrencyLimit: z.number().int().min(1).max(32),
  });

  app.patch('/v1/admin/plans/:planId', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {planId} = req.params as {planId: string};
    const parsed = planUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid plan configuration values.', 400);
    }

    const MB = 1024 * 1024;
    await db
      .update(planConfigs)
      .set({
        monthlyPriceCents: Math.round(parsed.data.monthlyPriceUsd * 100),
        annualPriceCents: Math.round(parsed.data.annualPriceUsd * 100),
        dailyJobsLimit: parsed.data.dailyJobsLimit,
        dailyUnitsLimit: parsed.data.dailyUnitsLimit,
        maxFileBytes: parsed.data.maxFileMB * MB,
        maxBatchTotalBytes: parsed.data.maxFileMB * 2 * MB,
        maxPdfPages: parsed.data.maxPdfPages,
        ocrMaxPages: parsed.data.ocrMaxPages,
        concurrencyLimit: parsed.data.concurrencyLimit,
        updatedAt: new Date(),
      })
      .where(eq(planConfigs.planId, planId));

    const {invalidatePlanCache} = await import('../../services/entitlementService.js');
    invalidatePlanCache();

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.plan_config.updated',
      resourceId: planId,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {updated: true, planId},
    };
  });

  // Admin Cancel / Purge Conversion Job
  app.delete('/v1/admin/jobs/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    const {id} = req.params as {id: string};
    const now = new Date();

    await db
      .update(jobs)
      .set({
        status: 'cancelled',
        stage: 'Purged by Admin',
        extractedText: null,
        deletedAt: now,
        updatedAt: now,
      })
      .where(eq(jobs.id, id));

    await db.insert(auditEvents).values({
      actorType: 'admin',
      actorId: admin.userId!,
      eventType: 'admin.job.purged',
      resourceId: id,
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {purged: true, jobId: id},
    };
  });
}