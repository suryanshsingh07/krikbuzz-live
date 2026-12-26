import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load backend/.env regardless of whether the process starts from repo root or backend/.
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),

  DATABASE_URL: z.string().default(''),
  REDIS_URL: z.string().default(''),

  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default(
      process.env.NODE_ENV === 'production'
        ? ''
        : 'dev-only-insecure-secret-change-in-prod'
    ),
  JWT_EXPIRES_IN: z.string().default('24h'),

  SUPERADMIN_EMAIL: z.string().email().optional(),
  SUPERADMIN_PASSWORD: z.string().min(8).optional(),
  SUPERADMIN_NAME: z.string().min(1).default('Chief Scorer'),

  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_NAME: z.string().min(1).default('Match Admin'),

  DEMO_BALL_INTERVAL_MS: z.coerce.number().int().min(200).max(60000).default(2500),

  LLM_PROVIDER: z.enum(['gemini', 'groq', 'auto', 'none']).default('none'),
  LLM_MODEL: z.string().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(6000),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  GROQ_API_KEY: z.string().default(''),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),

  // Optional real-world live cricket API (https://cricketdata.org / CricAPI free key)
  CRICKET_API_KEY: z.string().default(''),

  // Optional SMTP settings for one-time password reset emails
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default(''),
});

// Normalize empty strings for optional email/password fields to undefined
function cleanOptional(value: string | undefined): string | undefined {
  if (!value || value.trim() === '') return undefined;
  return value.trim();
}

const parsed = envSchema.safeParse({
  ...process.env,
  SUPERADMIN_EMAIL: cleanOptional(process.env.SUPERADMIN_EMAIL),
  SUPERADMIN_PASSWORD: cleanOptional(process.env.SUPERADMIN_PASSWORD),
  SUPERADMIN_NAME: cleanOptional(process.env.SUPERADMIN_NAME),
  ADMIN_EMAIL: cleanOptional(process.env.ADMIN_EMAIL),
  ADMIN_PASSWORD: cleanOptional(process.env.ADMIN_PASSWORD),
  ADMIN_NAME: cleanOptional(process.env.ADMIN_NAME),
});

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
export type AppConfig = typeof config;
