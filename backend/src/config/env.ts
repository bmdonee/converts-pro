import 'dotenv/config';
import {z} from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4080),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z
    .string()
    .min(10)
    .default('postgresql://fileconvert:fileconvert_dev_password@127.0.0.1:5432/fileconvert'),
  COOKIE_SECRET: z.string().min(32).default('dev_cookie_secret_change_me_at_least_32_chars_long'),
  IP_HASH_SALT: z.string().min(16).default('dev_ip_hash_salt_change_me_at_least_32_chars_long'),
  CORS_ALLOWED_ORIGINS: z.string().default('https://converts.pro,https://www.converts.pro,http://localhost:3000,http://localhost:3080'),
  ADMIN_EMAILS: z.string().default('admin@converts.pro'),
  SUPER_ADMIN_EMAIL: z.string().email().default('admin@converts.pro'),
  SUPER_ADMIN_INITIAL_PASSWORD: z.string().min(8).default('SuperAdmin#109327736!'),
  ENABLE_SEARCHABLE_PDF: z
    .string()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true'),
  ENABLE_HEIC_SUPPORT: z
    .string()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true'),
  BYPASS_QUOTA_FOR_DEV: z
    .string()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true'),
  GUEST_DAILY_LIMIT: z.coerce.number().int().positive().default(5),
  REGISTERED_FREE_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
  JOB_TEMP_DIR: z.string().default('/tmp/fileconvert-jobs'),
  R2_ACCOUNT_ID: z.string().default('mock_account_id'),
  R2_ACCESS_KEY_ID: z.string().default('mock_access_key'),
  R2_SECRET_ACCESS_KEY: z.string().default('mock_secret_key'),
  R2_BUCKET_NAME: z.string().default('fileconvert-temp-private'),
  R2_ENDPOINT: z.string().default('https://mock_account_id.r2.cloudflarestorage.com'),
  FRONTEND_URL: z.string().default('https://converts.pro'),
  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('Converts <noreply@converts.pro>'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  GOOGLE_REDIRECT_URI: z.string().default('https://converts.pro/api/v1/auth/google/callback'),
});

export const env = envSchema.parse(process.env);

export const allowedCorsOrigins = env.CORS_ALLOWED_ORIGINS.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export const adminEmailsSet = new Set(
  env.ADMIN_EMAILS.split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);