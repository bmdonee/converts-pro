import crypto from 'node:crypto';
import type {FastifyInstance} from 'fastify';
import argon2 from 'argon2';
import {and, desc, eq, gt, isNull} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../../db/index.js';
import {
  auditEvents,
  emailVerificationOtps,
  guestSessions,
  passwordResetTokens,
  users,
} from '../../db/schema.js';
import {
  createOrRefreshGuestSession,
  hashRawToken,
  requireActor,
  resolveOptionalActor,
  USER_COOKIE_NAME,
} from '../actor.js';
import {AppError} from '../errors.js';
import {adminEmailsSet, env} from '../../config/env.js';
import {
  sendPasswordResetEmail,
  sendRegistrationOtpEmail,
  sendWelcomeEmail,
} from '../../services/emailService.js';

const OTP_COOLDOWN_SECONDS = 30;
const OTP_MAX_RESENDS = 3;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

const OAUTH_STATE_COOKIE = 'fc_google_oauth_state';

const registerInputSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(80),
  lastName: z.string().trim().min(1, 'Last name is required.').max(80),
  company: z.string().trim().max(120).optional().nullable(),
  countryCode: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, 'Select a valid country dialing code.')
    .default('+971'),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[\d\s-]{6,18}$/, 'Enter a valid mobile phone number.'),
  email: z.string().trim().email().max(255),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginInputSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

const prefsInputSchema = z.object({
  defaultStripMetadata: z.boolean(),
});

const profileUpdateSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(80),
  lastName: z.string().trim().min(1, 'Last name is required.').max(80),
  company: z.string().trim().max(120).optional().nullable(),
  countryCode: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, 'Invalid country code.'),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[\d\s-]{6,18}$/, 'Enter a valid mobile phone number.'),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post('/v1/guest/sessions', async (req, reply) => {
    const session = await createOrRefreshGuestSession(req, reply);
    return {
      requestId: req.id,
      data: {
        sessionId: session.sessionId,
        actorType: 'guest' as const,
        expiresAt: session.expiresAt.toISOString(),
      },
    };
  });

  app.get('/v1/me', async (req, reply) => {
    const actor = (await resolveOptionalActor(req)) ?? (await requireActor(req, reply));
    return {
      requestId: req.id,
      data: {
        authenticated: actor.actorType === 'user',
        actorType: actor.actorType,
        planId: actor.planId,
        role: actor.role,
        ...(actor.email ? {email: actor.email} : {}),
        ...(actor.firstName !== undefined ? {firstName: actor.firstName} : {}),
        ...(actor.lastName !== undefined ? {lastName: actor.lastName} : {}),
        ...(actor.company !== undefined ? {company: actor.company} : {}),
        ...(actor.countryCode !== undefined ? {countryCode: actor.countryCode} : {}),
        ...(actor.mobileNumber !== undefined ? {mobileNumber: actor.mobileNumber} : {}),
        ...(actor.authProvider !== undefined ? {authProvider: actor.authProvider} : {}),
        defaultStripMetadata: actor.defaultStripMetadata,
      },
    };
  });

  app.patch('/v1/me/preferences', async (req, reply) => {
    const parsed = prefsInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid preference payload.', 400);
    }

    const actor = await requireActor(req, reply);
    if (actor.actorType === 'user' && actor.userId) {
      await db
        .update(users)
        .set({defaultStripMetadata: parsed.data.defaultStripMetadata, updatedAt: new Date()})
        .where(eq(users.id, actor.userId));
    } else if (actor.guestSessionId) {
      await db
        .update(guestSessions)
        .set({defaultStripMetadata: parsed.data.defaultStripMetadata})
        .where(eq(guestSessions.id, actor.guestSessionId));
    }

    const updatedActor = (await resolveOptionalActor(req)) ?? actor;
    return {
      requestId: req.id,
      data: {
        authenticated: updatedActor.actorType === 'user',
        actorType: updatedActor.actorType,
        planId: updatedActor.planId,
        role: updatedActor.role,
        ...(updatedActor.email ? {email: updatedActor.email} : {}),
        ...(updatedActor.firstName !== undefined ? {firstName: updatedActor.firstName} : {}),
        ...(updatedActor.lastName !== undefined ? {lastName: updatedActor.lastName} : {}),
        ...(updatedActor.company !== undefined ? {company: updatedActor.company} : {}),
        ...(updatedActor.countryCode !== undefined ? {countryCode: updatedActor.countryCode} : {}),
        ...(updatedActor.mobileNumber !== undefined ? {mobileNumber: updatedActor.mobileNumber} : {}),
        ...(updatedActor.authProvider !== undefined ? {authProvider: updatedActor.authProvider} : {}),
        defaultStripMetadata: parsed.data.defaultStripMetadata,
      },
    };
  });

  // Update user profile fields (First Name, Last Name, Company, Country Code, Mobile Number — Email is immutable)
  app.patch('/v1/me/profile', async (req) => {
    const actor = await resolveOptionalActor(req);
    if (!actor || actor.actorType !== 'user' || !actor.userId) {
      throw new AppError('UNSUPPORTED_FORMAT', 'You must be signed in to update your profile.', 401);
    }

    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid profile details.';
      throw new AppError('UNSUPPORTED_FORMAT', firstIssue, 400);
    }

    const cleanMobile = parsed.data.mobileNumber.replace(/\s+/g, '');
    const cleanCompany = parsed.data.company?.trim() || null;

    const [updated] = await db
      .update(users)
      .set({
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        company: cleanCompany,
        countryCode: parsed.data.countryCode,
        mobileNumber: cleanMobile,
        updatedAt: new Date(),
      })
      .where(eq(users.id, actor.userId))
      .returning();

    await db.insert(auditEvents).values({
      actorType: 'user',
      actorId: actor.userId,
      eventType: 'user.profile.updated',
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        authenticated: true,
        actorType: 'user' as const,
        planId: actor.planId,
        role: actor.role,
        email: updated.email,
        firstName: updated.firstName,
        lastName: updated.lastName,
        company: updated.company,
        countryCode: updated.countryCode,
        mobileNumber: updated.mobileNumber,
        authProvider: updated.authProvider === 'google' ? ('google' as const) : ('email' as const),
        defaultStripMetadata: updated.defaultStripMetadata,
      },
    };
  });

  // Registration (Creates account, sends Welcome Email via Resend, redirects user to /login)
  app.post('/v1/auth/register', async (req) => {
    const parsed = registerInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Please complete all required registration fields.';
      throw new AppError('UNSUPPORTED_FORMAT', firstIssue, 400);
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing && existing.emailVerified) {
      throw new AppError('UNSUPPORTED_FORMAT', 'An account with this email already exists. Please sign in.', 409);
    }

    const passwordHash = await argon2.hash(parsed.data.password, {
      type: argon2.argon2id,
    });

    const assignedRole = 'user';
    const cleanMobile = parsed.data.mobileNumber.replace(/\s+/g, '');
    const cleanCompany = parsed.data.company?.trim() || null;

    let userRecord = existing;
    if (userRecord) {
      const [updated] = await db
        .update(users)
        .set({
          passwordHash,
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          company: cleanCompany,
          countryCode: parsed.data.countryCode,
          mobileNumber: cleanMobile,
          emailVerified: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash,
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          company: cleanCompany,
          countryCode: parsed.data.countryCode,
          mobileNumber: cleanMobile,
          authProvider: 'email',
          role: assignedRole,
          emailVerified: false,
        })
        .returning();
      userRecord = created;
    }

    // Generate 6-digit OTP and store SHA-256 hash
    const otpCode = generateSixDigitOtp();
    const otpHash = hashRawToken(`${normalizedEmail}:${otpCode}`);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await db
      .delete(emailVerificationOtps)
      .where(eq(emailVerificationOtps.userId, userRecord.id));

    await db.insert(emailVerificationOtps).values({
      userId: userRecord.id,
      email: normalizedEmail,
      otpHash,
      resendCount: 0,
      failedAttempts: 0,
      lastSentAt: now,
      expiresAt,
    });

    const emailRes = await sendRegistrationOtpEmail({
      email: userRecord.email,
      firstName: userRecord.firstName,
      otpCode,
    });

    await db.insert(auditEvents).values({
      actorType: 'user',
      actorId: userRecord.id,
      eventType: 'user.registered.otp_sent',
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        authenticated: false,
        requiresLogin: true,
        requiresOtpVerification: true,
        email: userRecord.email,
        planId: 'FREE' as const,
        cooldownSeconds: OTP_COOLDOWN_SECONDS,
        resendsRemaining: OTP_MAX_RESENDS,
        ...(env.NODE_ENV !== 'production' && !emailRes.sentViaResend ? {devOtpCode: otpCode} : {}),
        isMockAuth: false,
      },
    };
  });

  // Verify 6-Digit Email Registration OTP
  app.post('/v1/auth/verify-otp', async (req) => {
    const body = z
      .object({
        email: z.string().trim().email().max(255),
        otpCode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit verification code.'),
      })
      .safeParse(req.body);

    if (!body.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Enter the 6-digit verification code sent to your email.', 400);
    }

    const normalizedEmail = body.data.email.trim().toLowerCase();
    const [otpRecord] = await db
      .select()
      .from(emailVerificationOtps)
      .where(and(eq(emailVerificationOtps.email, normalizedEmail), isNull(emailVerificationOtps.verifiedAt)))
      .orderBy(desc(emailVerificationOtps.createdAt))
      .limit(1);

    if (!otpRecord) {
      throw new AppError('JOB_NOT_FOUND', 'No pending verification code found for this email.', 404);
    }

    if (otpRecord.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        'JOB_EXPIRED',
        'This verification code has expired. Click "Resend code" to receive a new 6-digit code.',
        410,
      );
    }

    if (otpRecord.failedAttempts >= 5) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many incorrect attempts. Please click "Resend code" to generate a new verification code.',
        429,
      );
    }

    const expectedHash = hashRawToken(`${normalizedEmail}:${body.data.otpCode}`);
    if (otpRecord.otpHash !== expectedHash) {
      await db
        .update(emailVerificationOtps)
        .set({failedAttempts: otpRecord.failedAttempts + 1})
        .where(eq(emailVerificationOtps.id, otpRecord.id));
      throw new AppError('UNSUPPORTED_FORMAT', 'Incorrect 6-digit verification code. Please check and try again.', 400);
    }

    const now = new Date();
    await db
      .update(emailVerificationOtps)
      .set({verifiedAt: now})
      .where(eq(emailVerificationOtps.id, otpRecord.id));

    const [verifiedUser] = await db
      .update(users)
      .set({emailVerified: true, updatedAt: now})
      .where(eq(users.id, otpRecord.userId))
      .returning();

    await db.insert(auditEvents).values({
      actorType: 'user',
      actorId: otpRecord.userId,
      eventType: 'user.email.verified_otp',
      requestId: String(req.id),
    });

    if (verifiedUser) {
      sendWelcomeEmail({
        email: verifiedUser.email,
        firstName: verifiedUser.firstName,
      }).catch(() => {});
    }

    return {
      requestId: req.id,
      data: {
        verified: true,
        email: normalizedEmail,
        message: 'Email verified successfully! You can now sign in.',
      },
    };
  });

  // Resend 6-Digit Email OTP (30-Second Cooldown & Maximum 3 Resends)
  app.post('/v1/auth/resend-otp', async (req) => {
    const body = z
      .object({
        email: z.string().trim().email().max(255),
      })
      .safeParse(req.body);

    if (!body.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Enter a valid email address.', 400);
    }

    const normalizedEmail = body.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user) {
      throw new AppError('JOB_NOT_FOUND', 'Account not found.', 404);
    }

    if (user.emailVerified) {
      return {
        requestId: req.id,
        data: {
          sent: false,
          alreadyVerified: true,
          resendsRemaining: 0,
          cooldownSeconds: 0,
          message: 'This email is already verified. Please sign in.',
        },
      };
    }

    const [otpRecord] = await db
      .select()
      .from(emailVerificationOtps)
      .where(and(eq(emailVerificationOtps.userId, user.id), isNull(emailVerificationOtps.verifiedAt)))
      .orderBy(desc(emailVerificationOtps.createdAt))
      .limit(1);

    const now = new Date();

    if (otpRecord) {
      // 1. Check 3-Resend Maximum Cap
      if (otpRecord.resendCount >= OTP_MAX_RESENDS) {
        throw new AppError(
          'RATE_LIMITED',
          `Maximum limit of ${OTP_MAX_RESENDS} code resends reached. Please check your spam folder or register again later.`,
          429,
          {resendsRemaining: 0, cooldownSeconds: 0},
        );
      }

      // 2. Check 30-Second Timeline Cooldown
      const elapsedSeconds = Math.floor((now.getTime() - otpRecord.lastSentAt.getTime()) / 1000);
      if (elapsedSeconds < OTP_COOLDOWN_SECONDS) {
        const waitSeconds = OTP_COOLDOWN_SECONDS - elapsedSeconds;
        throw new AppError(
          'RATE_LIMITED',
          `Please wait ${waitSeconds} seconds before requesting another verification code.`,
          429,
          {
            cooldownSeconds: waitSeconds,
            resendsRemaining: OTP_MAX_RESENDS - otpRecord.resendCount,
          },
        );
      }
    }

    const nextResendCount = (otpRecord?.resendCount ?? 0) + 1;
    const newOtpCode = generateSixDigitOtp();
    const newOtpHash = hashRawToken(`${normalizedEmail}:${newOtpCode}`);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    if (otpRecord) {
      await db
        .update(emailVerificationOtps)
        .set({
          otpHash: newOtpHash,
          resendCount: nextResendCount,
          failedAttempts: 0,
          lastSentAt: now,
          expiresAt,
        })
        .where(eq(emailVerificationOtps.id, otpRecord.id));
    } else {
      await db.insert(emailVerificationOtps).values({
        userId: user.id,
        email: normalizedEmail,
        otpHash: newOtpHash,
        resendCount: 1,
        failedAttempts: 0,
        lastSentAt: now,
        expiresAt,
      });
    }

    const emailRes = await sendRegistrationOtpEmail({
      email: user.email,
      firstName: user.firstName,
      otpCode: newOtpCode,
    });

    const resendsRemaining = Math.max(0, OTP_MAX_RESENDS - nextResendCount);

    return {
      requestId: req.id,
      data: {
        sent: true,
        resendsUsed: nextResendCount,
        resendsRemaining,
        cooldownSeconds: OTP_COOLDOWN_SECONDS,
        message: `New 6-digit verification code sent (${resendsRemaining} of ${OTP_MAX_RESENDS} resends remaining).`,
        ...(env.NODE_ENV !== 'production' && !emailRes.sentViaResend ? {devOtpCode: newOtpCode} : {}),
      },
    };
  });

  // Email & Password Login
  app.post('/v1/auth/login', async (req, reply) => {
    const parsed = loginInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid email or password.', 400);
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user || user.status !== 'active') {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid email or password.', 401);
    }

    if (!user.passwordHash) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'This account was created with Google. Please click "Continue with Google" or use Forgot Password to set a password.',
        401,
      );
    }

    const validPassword = await argon2.verify(user.passwordHash, parsed.data.password);
    if (!validPassword) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Invalid email or password.', 401);
    }

    if (!user.emailVerified) {
      throw new AppError(
        'UNSUPPORTED_FORMAT',
        'Please verify the 6-digit code sent to your email before signing in.',
        403,
        {requiresOtpVerification: true, email: user.email},
      );
    }

    reply.setCookie(USER_COOKIE_NAME, user.id, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      signed: true,
      maxAge: 7 * 24 * 60 * 60,
    });

    return {
      requestId: req.id,
      data: {
        authenticated: true,
        email: user.email,
        planId: 'FREE' as const,
        isMockAuth: false,
      },
    };
  });

  app.post('/v1/auth/logout', async (req, reply) => {
    reply.clearCookie(USER_COOKIE_NAME, {path: '/'});
    return {
      requestId: req.id,
      data: {loggedOut: true},
    };
  });

  // Forgot Password — Generates 30-min token & sends Resend email
  app.post('/v1/auth/forgot-password', async (req) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'Enter a valid email address.', 400);
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let devResetUrl: string | undefined;

    if (user && user.status === 'active') {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashRawToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await db.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash,
        expiresAt,
      });

      const baseUrl = env.FRONTEND_URL.replace(/\/+$/, '');
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

      const emailRes = await sendPasswordResetEmail({
        email: user.email,
        firstName: user.firstName,
        resetUrl,
      });

      // In local development when RESEND_API_KEY is empty, return the reset link for instant 1-click testing
      if (!emailRes.sentViaResend && env.NODE_ENV !== 'production') {
        devResetUrl = resetUrl;
      }

      await db.insert(auditEvents).values({
        actorType: 'user',
        actorId: user.id,
        eventType: 'user.password_reset.requested',
        requestId: String(req.id),
      });
    }

    return {
      requestId: req.id,
      data: {
        sent: true,
        message: 'If an account exists for that email, a password reset link has been sent.',
        ...(devResetUrl ? {devResetUrl} : {}),
      },
    };
  });

  // Reset Password — Verifies 30-min token & updates Argon2id password hash
  app.post('/v1/auth/reset-password', async (req) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid reset token or password.';
      throw new AppError('UNSUPPORTED_FORMAT', msg, 400);
    }

    const tokenHash = hashRawToken(parsed.data.token);
    const [resetRecord] = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!resetRecord) {
      throw new AppError(
        'JOB_EXPIRED',
        'This password reset link is invalid or has expired (links are valid for 30 minutes). Please request a new one.',
        400,
      );
    }

    const newPasswordHash = await argon2.hash(parsed.data.password, {
      type: argon2.argon2id,
    });

    const now = new Date();
    await db
      .update(users)
      .set({passwordHash: newPasswordHash, updatedAt: now})
      .where(eq(users.id, resetRecord.userId));

    await db
      .update(passwordResetTokens)
      .set({usedAt: now})
      .where(eq(passwordResetTokens.id, resetRecord.id));

    await db.insert(auditEvents).values({
      actorType: 'user',
      actorId: resetRecord.userId,
      eventType: 'user.password_reset.completed',
      requestId: String(req.id),
    });

    return {
      requestId: req.id,
      data: {
        reset: true,
        message: 'Your password has been updated. You can now sign in.',
      },
    };
  });

  // Google OAuth 2.0 Start (Redirects to Google Consent Screen, or dev simulation when unconfigured in local dev)
  app.get('/v1/auth/google/start', async (req, reply) => {
    const state = crypto.randomBytes(24).toString('hex');
    reply.setCookie(OAUTH_STATE_COOKIE, state, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      signed: true,
      maxAge: 600,
    });

    if (!env.GOOGLE_CLIENT_ID.trim() || !env.GOOGLE_CLIENT_SECRET.trim()) {
      const baseUrl = env.FRONTEND_URL.replace(/\/+$/, '');
      return reply.redirect(`${baseUrl}/login?error=google_not_configured`);
    }

    const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    googleAuthUrl.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
    googleAuthUrl.searchParams.set('redirect_uri', env.GOOGLE_REDIRECT_URI);
    googleAuthUrl.searchParams.set('response_type', 'code');
    googleAuthUrl.searchParams.set('scope', 'openid email profile');
    googleAuthUrl.searchParams.set('state', state);
    googleAuthUrl.searchParams.set('access_type', 'online');
    googleAuthUrl.searchParams.set('prompt', 'select_account');

    return reply.redirect(googleAuthUrl.toString());
  });

  // Google OAuth 2.0 Callback
  app.get('/v1/auth/google/callback', async (req, reply) => {
    const query = req.query as {
      code?: string;
      state?: string;
      error?: string;
      devEmail?: string;
      devFirstName?: string;
      devLastName?: string;
    };
    const baseUrl = env.FRONTEND_URL.replace(/\/+$/, '');

    if (query.error || !query.code) {
      return reply.redirect(`${baseUrl}/login?error=google_cancelled`);
    }

    const rawStateCookie = req.cookies[OAUTH_STATE_COOKIE];
    const unsignedState = rawStateCookie ? req.unsignCookie(rawStateCookie) : null;
    reply.clearCookie(OAUTH_STATE_COOKIE, {path: '/'});

    if (!unsignedState?.valid || !unsignedState.value || unsignedState.value !== query.state) {
      return reply.redirect(`${baseUrl}/login?error=google_state_mismatch`);
    }

    let googleEmail = '';
    let googleSub = '';
    let firstName = '';
    let lastName = '';

    if (query.code === 'dev_simulated_google_code' && env.NODE_ENV !== 'production' && !env.GOOGLE_CLIENT_ID.trim()) {
      googleEmail = (query.devEmail || 'google.user@gmail.com').trim().toLowerCase();
      googleSub = `google_dev_${hashRawToken(googleEmail).slice(0, 16)}`;
      firstName = query.devFirstName || 'Google';
      lastName = query.devLastName || 'User';
    } else {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({
          code: query.code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: env.GOOGLE_REDIRECT_URI,
          grant_type: 'authorization_code',
        }),
      });

      if (!tokenRes.ok) {
        return reply.redirect(`${baseUrl}/login?error=google_token_exchange_failed`);
      }

      const tokenData = (await tokenRes.json()) as {access_token?: string};
      if (!tokenData.access_token) {
        return reply.redirect(`${baseUrl}/login?error=google_token_missing`);
      }

      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: {Authorization: `Bearer ${tokenData.access_token}`},
      });

      if (!profileRes.ok) {
        return reply.redirect(`${baseUrl}/login?error=google_profile_failed`);
      }

      const profile = (await profileRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        given_name?: string;
        family_name?: string;
        name?: string;
      };

      if (!profile.email || !profile.sub) {
        return reply.redirect(`${baseUrl}/login?error=google_email_missing`);
      }

      googleEmail = profile.email.trim().toLowerCase();
      googleSub = profile.sub;
      firstName = profile.given_name || profile.name?.split(' ')[0] || 'User';
      lastName = profile.family_name || profile.name?.split(' ').slice(1).join(' ') || '';
    }

    // Find existing user by email or googleId
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, googleEmail))
      .limit(1);

    let userRecord = existingUser;

    if (userRecord) {
      if (!userRecord.googleId) {
        const [linked] = await db
          .update(users)
          .set({
            googleId: googleSub,
            firstName: userRecord.firstName || firstName,
            lastName: userRecord.lastName || lastName,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userRecord.id))
          .returning();
        userRecord = linked;
      }
    } else {
      const assignedRole = adminEmailsSet.has(googleEmail) ? 'admin' : 'user';
      const [created] = await db
        .insert(users)
        .values({
          email: googleEmail,
          passwordHash: null,
          firstName,
          lastName,
          countryCode: '+971',
          mobileNumber: '',
          authProvider: 'google',
          googleId: googleSub,
          role: assignedRole,
          emailVerified: true,
        })
        .returning();
      userRecord = created;

      sendWelcomeEmail({
        email: created.email,
        firstName: created.firstName,
      }).catch(() => {});
    }

    reply.setCookie(USER_COOKIE_NAME, userRecord.id, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      signed: true,
      maxAge: 7 * 24 * 60 * 60,
    });

    return reply.redirect(`${baseUrl}/app`);
  });
}