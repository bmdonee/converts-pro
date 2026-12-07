import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name').notNull().default(''),
  company: text('company'),
  countryCode: text('country_code').notNull().default('+971'),
  mobileNumber: text('mobile_number').notNull().default(''),
  authProvider: text('auth_provider').notNull().default('email'), // 'email' | 'google'
  googleId: text('google_id').unique(),
  role: text('role').notNull().default('user'), // 'user' | 'admin' | 'super_admin'
  adminRole: text('admin_role').default('super_admin'), // 'super_admin' (ready for future roles_permissions table)
  planId: text('plan_id').notNull().default('FREE'), // 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS'
  status: text('status').notNull().default('active'),
  emailVerified: boolean('email_verified').notNull().default(false),
  defaultStripMetadata: boolean('default_strip_metadata').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', {withTimezone: true}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  usedAt: timestamp('used_at', {withTimezone: true}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const emailVerificationOtps = pgTable('email_verification_otps', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  email: text('email').notNull(),
  otpHash: text('otp_hash').notNull(),
  resendCount: integer('resend_count').notNull().default(0), // Hard cap at 3 resends
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lastSentAt: timestamp('last_sent_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  verifiedAt: timestamp('verified_at', {withTimezone: true}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const adminSessions = pgTable('admin_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  tokenHash: text('token_hash').notNull().unique(),
  role: text('role').notNull().default('super_admin'),
  ipHash: text('ip_hash').notNull(),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  revokedAt: timestamp('revoked_at', {withTimezone: true}),
});

export const guestSessions = pgTable('guest_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  ipHash: text('ip_hash').notNull(),
  defaultStripMetadata: boolean('default_strip_metadata').notNull().default(true),
  riskScore: integer('risk_score').notNull().default(0),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
});

export const uploads = pgTable('uploads', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').references(() => users.id, {onDelete: 'set null'}),
  guestSessionId: uuid('guest_session_id').references(() => guestSessions.id, {onDelete: 'set null'}),
  toolId: text('tool_id').notNull(),
  objectKey: text('object_key').notNull().unique(),
  originalName: text('original_name').notNull(),
  declaredMime: text('declared_mime').notNull(),
  actualMime: text('actual_mime'),
  sizeBytes: bigint('size_bytes', {mode: 'number'}).notNull(),
  etag: text('etag'),
  status: text('status').notNull().default('created'), // 'created' | 'uploaded' | 'deleted'
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  deletedAt: timestamp('deleted_at', {withTimezone: true}),
});

export const jobs = pgTable('jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').references(() => users.id, {onDelete: 'set null'}),
  guestSessionId: uuid('guest_session_id').references(() => guestSessions.id, {onDelete: 'set null'}),
  toolId: text('tool_id').notNull(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('queued'), // JobState enum
  stage: text('stage').notNull().default('Queued for worker'),
  progress: integer('progress'),
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  originalTotalBytes: bigint('original_total_bytes', {mode: 'number'}).notNull().default(0),
  processingDurationMs: integer('processing_duration_ms'),
  extractedText: text('extracted_text'),
  idempotencyKey: text('idempotency_key').notNull(),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  deletedAt: timestamp('deleted_at', {withTimezone: true}),
});

export const jobInputs = pgTable(
  'job_inputs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, {onDelete: 'cascade'}),
    uploadId: uuid('upload_id')
      .notNull()
      .references(() => uploads.id, {onDelete: 'cascade'}),
    sequenceOrder: integer('sequence_order').notNull(),
  },
  (table) => [uniqueIndex('job_inputs_job_seq_idx').on(table.jobId, table.sequenceOrder)],
);

export const jobOutputs = pgTable('job_outputs', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, {onDelete: 'cascade'}),
  uploadId: uuid('upload_id').references(() => uploads.id, {onDelete: 'set null'}),
  objectKey: text('object_key').notNull().unique(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: bigint('size_bytes', {mode: 'number'}).notNull(),
  sequenceOrder: integer('sequence_order').notNull().default(1),
  isArchive: boolean('is_archive').notNull().default(false),
  width: integer('width'),
  height: integer('height'),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  deletedAt: timestamp('deleted_at', {withTimezone: true}),
});

export const usageCounters = pgTable(
  'usage_counters',
  {
    ownerKey: text('owner_key').notNull(),
    periodDate: date('period_date').notNull(),
    jobsCount: integer('jobs_count').notNull().default(0),
    bytesUploaded: bigint('bytes_uploaded', {mode: 'number'}).notNull().default(0),
    updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
  },
  (table) => [primaryKey({columns: [table.ownerKey, table.periodDate]})],
);

export const entitlements = pgTable(
  'entitlements',
  {
    planId: text('plan_id').notNull(), // 'FREE' | 'REGISTERED_FREE' | 'STARTER' | 'PRO'
    toolId: text('tool_id').notNull(),
    dailyJobs: integer('daily_jobs').notNull(),
    maxFileBytes: bigint('max_file_bytes', {mode: 'number'}).notNull(),
    maxFilesPerJob: integer('max_files_per_job').notNull(),
    maxPages: integer('max_pages').notNull().default(10),
    concurrency: integer('concurrency').notNull().default(1),
    priority: integer('priority').notNull().default(1),
  },
  (table) => [primaryKey({columns: [table.planId, table.toolId]})],
);

export const planConfigs = pgTable('plan_configs', {
  planId: text('plan_id').primaryKey(), // 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS'
  name: text('name').notNull(),
  badge: text('badge'),
  tagline: text('tagline').notNull(),
  monthlyPriceCents: integer('monthly_price_cents').notNull().default(0),
  annualPriceCents: integer('annual_price_cents').notNull().default(0),
  dailyJobsLimit: integer('daily_jobs_limit').notNull().default(10),
  dailyUnitsLimit: integer('daily_units_limit').notNull().default(15),
  maxFileBytes: bigint('max_file_bytes', {mode: 'number'}).notNull().default(25 * 1024 * 1024),
  maxBatchTotalBytes: bigint('max_batch_total_bytes', {mode: 'number'}).notNull().default(50 * 1024 * 1024),
  maxFilesPerJob: integer('max_files_per_job').notNull().default(20),
  maxPdfPages: integer('max_pdf_pages').notNull().default(50),
  ocrMaxPages: integer('ocr_max_pages').notNull().default(10),
  concurrencyLimit: integer('concurrency_limit').notNull().default(1),
  priority: integer('priority').notNull().default(1),
  checkoutEnabled: boolean('checkout_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  provider: text('provider').notNull(),
  providerCustomerId: text('provider_customer_id').notNull(),
  providerSubscriptionId: text('provider_subscription_id').notNull(),
  planId: text('plan_id').notNull(),
  status: text('status').notNull(), // 'active' | 'past_due' | 'cancelled'
  billingPeriod: text('billing_period').notNull(), // 'monthly' | 'annual'
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  lastPaymentError: text('last_payment_error'),
  renewsAt: timestamp('renews_at', {withTimezone: true}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorType: text('actor_type').notNull(),
  actorId: text('actor_id').notNull(),
  eventType: text('event_type').notNull(),
  resourceId: text('resource_id'),
  requestId: text('request_id'),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const favorites = pgTable(
  'favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerKey: text('owner_key').notNull(),
    toolId: text('tool_id').notNull(),
    createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('favorites_owner_tool_idx').on(table.ownerKey, table.toolId)],
);

export const savedPresets = pgTable('saved_presets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerKey: text('owner_key').notNull(),
  name: text('name').notNull(),
  toolId: text('tool_id').notNull(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const shareLinks = pgTable('share_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerKey: text('owner_key').notNull(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, {onDelete: 'cascade'}),
  jobOutputId: uuid('job_output_id')
    .notNull()
    .references(() => jobOutputs.id, {onDelete: 'cascade'}),
  tokenHash: text('token_hash').notNull().unique(),
  accessCount: integer('access_count').notNull().default(0),
  revokedAt: timestamp('revoked_at', {withTimezone: true}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
});

export const workflowRuns = pgTable('workflow_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerKey: text('owner_key').notNull(),
  ownerUserId: uuid('owner_user_id').references(() => users.id, {onDelete: 'set null'}),
  guestSessionId: uuid('guest_session_id').references(() => guestSessions.id, {onDelete: 'set null'}),
  status: text('status').notNull().default('queued'), // 'queued' | 'processing' | 'completed' | 'failed' | 'expired'
  currentStep: integer('current_step').notNull().default(1),
  totalSteps: integer('total_steps').notNull().default(2),
  finalJobId: uuid('final_job_id').references(() => jobs.id, {onDelete: 'set null'}),
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
});

export const workflowSteps = pgTable('workflow_steps', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowRunId: uuid('workflow_run_id')
    .notNull()
    .references(() => workflowRuns.id, {onDelete: 'cascade'}),
  stepOrder: integer('step_order').notNull(),
  toolId: text('tool_id').notNull(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  childJobId: uuid('child_job_id').references(() => jobs.id, {onDelete: 'set null'}),
  status: text('status').notNull().default('queued'),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const usageLedger = pgTable('usage_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => jobs.id, {onDelete: 'cascade'}),
  ownerKey: text('owner_key').notNull(),
  ipHash: text('ip_hash').notNull(),
  unitsReserved: integer('units_reserved').notNull().default(1),
  bytesReserved: bigint('bytes_reserved', {mode: 'number'}).notNull().default(0),
  status: text('status').notNull().default('reserved'), // 'reserved' | 'settled' | 'refunded'
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const toolOverrides = pgTable('tool_overrides', {
  toolId: text('tool_id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  minPlanId: text('min_plan_id').notNull().default('FREE'), // 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS'
  unitCost: integer('unit_cost').notNull().default(1),
  maxFileBytesOverride: bigint('max_file_bytes_override', {mode: 'number'}),
  updatedBy: uuid('updated_by').references(() => users.id, {onDelete: 'set null'}),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const systemAnnouncements = pgTable('system_announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  message: text('message').notNull(),
  tone: text('tone').notNull().default('info'), // 'info' | 'warning' | 'maintenance'
  active: boolean('active').notNull().default(true),
  pauseUploads: boolean('pause_uploads').notNull().default(false),
  createdBy: uuid('created_by').references(() => users.id, {onDelete: 'set null'}),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});

export const billingEvents = pgTable('billing_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  providerEventId: text('provider_event_id').notNull().unique(),
  provider: text('provider').notNull().default('sandbox'),
  eventType: text('event_type').notNull(),
  userId: uuid('user_id').references(() => users.id, {onDelete: 'set null'}),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  processedAt: timestamp('processed_at', {withTimezone: true}).defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceNumber: text('invoice_number').notNull().default('INV-2026-0001'),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, {onDelete: 'cascade'}),
  planId: text('plan_id').notNull(),
  billingPeriod: text('billing_period').notNull(), // 'monthly' | 'annual'
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('USD'),
  status: text('status').notNull().default('paid'),
  periodStart: timestamp('period_start', {withTimezone: true}).defaultNow().notNull(),
  periodEnd: timestamp('period_end', {withTimezone: true}).notNull(),
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerKey: text('owner_key').notNull(),
  email: text('email'),
  topic: text('topic').notNull(),
  jobId: text('job_id'),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'in_progress' | 'resolved'
  createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', {withTimezone: true}).defaultNow().notNull(),
});