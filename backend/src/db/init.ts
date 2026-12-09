import argon2 from 'argon2';
import {pool, db} from './index.js';
import {entitlements, planConfigs, users} from './schema.js';
import {BACKEND_TOOLS} from '../config/tools.js';
import {env} from '../config/env.js';
import {eq, sql} from 'drizzle-orm';

export async function initializeDatabaseAndSeed(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(109327736)');
    await client.query(`
      CREATE EXTENSION IF NOT EXISTS "pgcrypto";

      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        default_strip_metadata BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS guest_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        token_hash TEXT NOT NULL UNIQUE,
        ip_hash TEXT NOT NULL,
        default_strip_metadata BOOLEAN NOT NULL DEFAULT TRUE,
        risk_score INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS uploads (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        guest_session_id UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
        tool_id TEXT NOT NULL,
        object_key TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        declared_mime TEXT NOT NULL,
        actual_mime TEXT,
        size_bytes BIGINT NOT NULL,
        etag TEXT,
        status TEXT NOT NULL DEFAULT 'created',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        deleted_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        guest_session_id UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
        tool_id TEXT NOT NULL,
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        status TEXT NOT NULL DEFAULT 'queued',
        stage TEXT NOT NULL DEFAULT 'Queued for worker',
        progress INTEGER,
        error_code TEXT,
        error_message TEXT,
        original_total_bytes BIGINT NOT NULL DEFAULT 0,
        extracted_text TEXT,
        idempotency_key TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        deleted_at TIMESTAMPTZ
      );

      CREATE UNIQUE INDEX IF NOT EXISTS jobs_owner_idempotency_idx
        ON jobs (COALESCE(owner_user_id, guest_session_id), idempotency_key);

      CREATE TABLE IF NOT EXISTS job_inputs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        upload_id UUID NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
        sequence_order INTEGER NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS job_inputs_job_seq_idx
        ON job_inputs (job_id, sequence_order);

      CREATE TABLE IF NOT EXISTS job_outputs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        upload_id UUID REFERENCES uploads(id) ON DELETE SET NULL,
        object_key TEXT NOT NULL UNIQUE,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes BIGINT NOT NULL,
        sequence_order INTEGER NOT NULL DEFAULT 1,
        is_archive BOOLEAN NOT NULL DEFAULT FALSE,
        width INTEGER,
        height INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        deleted_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS usage_counters (
        owner_key TEXT NOT NULL,
        period_date DATE NOT NULL,
        jobs_count INTEGER NOT NULL DEFAULT 0,
        bytes_uploaded BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (owner_key, period_date)
      );

      CREATE TABLE IF NOT EXISTS entitlements (
        plan_id TEXT NOT NULL,
        tool_id TEXT NOT NULL,
        daily_jobs INTEGER NOT NULL,
        max_file_bytes BIGINT NOT NULL,
        max_files_per_job INTEGER NOT NULL,
        max_pages INTEGER NOT NULL DEFAULT 10,
        concurrency INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (plan_id, tool_id)
      );

      CREATE TABLE IF NOT EXISTS subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_customer_id TEXT NOT NULL,
        provider_subscription_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        status TEXT NOT NULL,
        billing_period TEXT NOT NULL,
        renews_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_type TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        resource_id TEXT,
        request_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_id TEXT NOT NULL DEFAULT 'FREE';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS company TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT '+971';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_number TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'email';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE;
      ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS favorites (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_key TEXT NOT NULL,
        tool_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS favorites_owner_tool_idx
        ON favorites (owner_key, tool_id);

      CREATE TABLE IF NOT EXISTS saved_presets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_key TEXT NOT NULL,
        name TEXT NOT NULL,
        tool_id TEXT NOT NULL,
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS share_links (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_key TEXT NOT NULL,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        job_output_id UUID NOT NULL REFERENCES job_outputs(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        access_count INTEGER NOT NULL DEFAULT 0,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflow_runs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_key TEXT NOT NULL,
        owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        guest_session_id UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        current_step INTEGER NOT NULL DEFAULT 1,
        total_steps INTEGER NOT NULL DEFAULT 2,
        final_job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
        error_code TEXT,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflow_steps (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
        step_order INTEGER NOT NULL,
        tool_id TEXT NOT NULL,
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        child_job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        error_code TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS usage_ledger (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        owner_key TEXT NOT NULL,
        ip_hash TEXT NOT NULL,
        bytes_reserved BIGINT NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'reserved',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tool_overrides (
        tool_id TEXT PRIMARY KEY,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        max_file_bytes_override BIGINT,
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_role TEXT DEFAULT 'super_admin';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE;

      CREATE TABLE IF NOT EXISTS email_verification_otps (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        resend_count INTEGER NOT NULL DEFAULT 0,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL DEFAULT 'super_admin',
        ip_hash TEXT NOT NULL,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ
      );
      ALTER TABLE jobs ADD COLUMN IF NOT EXISTS processing_duration_ms INTEGER;

      CREATE TABLE IF NOT EXISTS system_announcements (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        message TEXT NOT NULL,
        tone TEXT NOT NULL DEFAULT 'info',
        active BOOLEAN NOT NULL DEFAULT TRUE,
        pause_uploads BOOLEAN NOT NULL DEFAULT FALSE,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS billing_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider_event_id TEXT NOT NULL UNIQUE,
        provider TEXT NOT NULL DEFAULT 'sandbox',
        event_type TEXT NOT NULL,
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_id TEXT NOT NULL,
        billing_period TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        status TEXT NOT NULL DEFAULT 'paid',
        period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        period_end TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS plan_configs (
        plan_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        badge TEXT,
        tagline TEXT NOT NULL,
        monthly_price_cents INTEGER NOT NULL DEFAULT 0,
        annual_price_cents INTEGER NOT NULL DEFAULT 0,
        daily_jobs_limit INTEGER NOT NULL DEFAULT 10,
        daily_units_limit INTEGER NOT NULL DEFAULT 15,
        max_file_bytes BIGINT NOT NULL DEFAULT 26214400,
        max_batch_total_bytes BIGINT NOT NULL DEFAULT 52428800,
        max_files_per_job INTEGER NOT NULL DEFAULT 20,
        max_pdf_pages INTEGER NOT NULL DEFAULT 50,
        ocr_max_pages INTEGER NOT NULL DEFAULT 10,
        concurrency_limit INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 1,
        checkout_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS last_payment_error TEXT;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

      ALTER TABLE usage_ledger ADD COLUMN IF NOT EXISTS units_reserved INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE tool_overrides ADD COLUMN IF NOT EXISTS min_plan_id TEXT NOT NULL DEFAULT 'FREE';
      ALTER TABLE tool_overrides ADD COLUMN IF NOT EXISTS unit_cost INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_number TEXT NOT NULL DEFAULT 'INV-2026-0001';

      CREATE TABLE IF NOT EXISTS support_tickets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_key TEXT NOT NULL,
        email TEXT,
        topic TEXT NOT NULL,
        job_id TEXT,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  } finally {
    await client.query('SELECT pg_advisory_unlock(109327736)').catch(() => {});
    client.release();
  }

  // Seed default entitlements for Guest ('FREE') and Registered Free User ('REGISTERED_FREE')
  for (const spec of Object.values(BACKEND_TOOLS)) {
    await db
      .insert(entitlements)
      .values([
        {
          planId: 'FREE',
          toolId: spec.toolId,
          dailyJobs: 5,
          maxFileBytes: spec.maxFileBytes,
          maxFilesPerJob: spec.maxFiles,
          maxPages: spec.maxPages ?? 10,
          concurrency: 1,
          priority: 1,
        },
        {
          planId: 'REGISTERED_FREE',
          toolId: spec.toolId,
          dailyJobs: 10,
          maxFileBytes: spec.maxFileBytes,
          maxFilesPerJob: spec.maxFiles,
          maxPages: spec.maxPages ?? 10,
          concurrency: 1,
          priority: 2,
        },
        {
          planId: 'STARTER',
          toolId: spec.toolId,
          dailyJobs: 50,
          maxFileBytes: spec.maxFileBytes * 2,
          maxFilesPerJob: Math.max(spec.maxFiles, 20),
          maxPages: (spec.maxPages ?? 10) * 2,
          concurrency: 2,
          priority: 3,
        },
        {
          planId: 'PRO',
          toolId: spec.toolId,
          dailyJobs: 200,
          maxFileBytes: spec.maxFileBytes * 4,
          maxFilesPerJob: Math.max(spec.maxFiles, 50),
          maxPages: (spec.maxPages ?? 10) * 5,
          concurrency: 4,
          priority: 4,
        },
        {
          planId: 'BUSINESS',
          toolId: spec.toolId,
          dailyJobs: 1000,
          maxFileBytes: spec.maxFileBytes * 8,
          maxFilesPerJob: Math.max(spec.maxFiles, 100),
          maxPages: (spec.maxPages ?? 10) * 10,
          concurrency: 8,
          priority: 5,
        },
      ])
      .onConflictDoUpdate({
        target: [entitlements.planId, entitlements.toolId],
        set: {
          maxFileBytes: sql`EXCLUDED.max_file_bytes`,
          maxFilesPerJob: sql`EXCLUDED.max_files_per_job`,
          maxPages: sql`EXCLUDED.max_pages`,
        },
      });
  }

  // Seed centralized plan_configs (Single source of truth for pricing, usage units, file sizes, page caps & concurrency)
  const MB = 1024 * 1024;
  await db
    .insert(planConfigs)
    .values([
      {
        planId: 'FREE',
        name: 'Free Launch',
        badge: 'Active Now',
        tagline: 'Instant guest conversions and optional free account convenience.',
        monthlyPriceCents: 0,
        annualPriceCents: 0,
        dailyJobsLimit: 10,
        dailyUnitsLimit: 15,
        maxFileBytes: 25 * MB,
        maxBatchTotalBytes: 50 * MB,
        maxFilesPerJob: 20,
        maxPdfPages: 75,
        ocrMaxPages: 15,
        concurrencyLimit: 1,
        priority: 1,
        checkoutEnabled: true,
      },
      {
        planId: 'STARTER',
        name: 'Starter',
        badge: 'Individual',
        tagline: 'Higher daily limits and larger documents for regular individual workflows.',
        monthlyPriceCents: 599,
        annualPriceCents: 5999,
        dailyJobsLimit: 50,
        dailyUnitsLimit: 75,
        maxFileBytes: 50 * MB,
        maxBatchTotalBytes: 100 * MB,
        maxFilesPerJob: 40,
        maxPdfPages: 200,
        ocrMaxPages: 50,
        concurrencyLimit: 2,
        priority: 3,
        checkoutEnabled: true,
      },
      {
        planId: 'PRO',
        name: 'Pro',
        badge: 'Most Popular',
        tagline: 'Heavy document, spreadsheet, and multi-page OCR capacity for professionals.',
        monthlyPriceCents: 1199,
        annualPriceCents: 11999,
        dailyJobsLimit: 200,
        dailyUnitsLimit: 300,
        maxFileBytes: 100 * MB,
        maxBatchTotalBytes: 250 * MB,
        maxFilesPerJob: 80,
        maxPdfPages: 500,
        ocrMaxPages: 150,
        concurrencyLimit: 4,
        priority: 4,
        checkoutEnabled: true,
      },
      {
        planId: 'BUSINESS',
        name: 'Business',
        badge: 'Unlimited* Pages',
        tagline: 'High-volume processing and maximum page capacity for power users and teams.',
        monthlyPriceCents: 2999,
        annualPriceCents: 29999,
        dailyJobsLimit: 1000,
        dailyUnitsLimit: 1500,
        maxFileBytes: 200 * MB,
        maxBatchTotalBytes: 500 * MB,
        maxFilesPerJob: 200,
        maxPdfPages: 2000,
        ocrMaxPages: 500,
        concurrencyLimit: 8,
        priority: 5,
        checkoutEnabled: true,
      },
    ])
    .onConflictDoUpdate({
      target: [planConfigs.planId],
      set: {
        maxPdfPages: sql`EXCLUDED.max_pdf_pages`,
        ocrMaxPages: sql`EXCLUDED.ocr_max_pages`,
        maxFilesPerJob: sql`EXCLUDED.max_files_per_job`,
      },
    });

  // Seed or ensure the root Super Admin account (admin@fileconvert.app) exists
  const rootEmail = env.SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const [existingRoot] = await db
    .select()
    .from(users)
    .where(eq(users.email, rootEmail))
    .limit(1);

  if (!existingRoot) {
    const passwordHash = await argon2.hash(env.SUPER_ADMIN_INITIAL_PASSWORD, {
      type: argon2.argon2id,
    });
    await db.insert(users).values({
      email: rootEmail,
      passwordHash,
      firstName: 'Super',
      lastName: 'Admin',
      company: 'FileConvert Operations',
      countryCode: '+971',
      mobileNumber: '500000000',
      authProvider: 'email',
      role: 'super_admin',
      adminRole: 'super_admin',
      planId: 'BUSINESS',
      status: 'active',
      emailVerified: true,
    });
  } else if (existingRoot.role !== 'super_admin' || !existingRoot.emailVerified) {
    await db
      .update(users)
      .set({
        role: 'super_admin',
        adminRole: 'super_admin',
        emailVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingRoot.id));
  }
}

// Allow running directly via `npm run db:init`
if (process.argv[1]?.endsWith('db/init.ts') || process.argv[1]?.endsWith('db/init.js')) {
  initializeDatabaseAndSeed()
    .then(() => {
      console.log('Database initialized and entitlements seeded.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Database initialization failed:', err);
      process.exit(1);
    });
}