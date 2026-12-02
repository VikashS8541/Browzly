require('dotenv').config();
const { z } = require('zod');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.string().default('info'),
  APPWRITE_ENDPOINT: z.string().url().optional(),
  APPWRITE_PROJECT_ID: z.string().optional(),
  APPWRITE_API_KEY: z.string().optional(),
  INSPECTOR_MAX_SESSIONS: z.coerce.number().int().positive().default(2),
  MAX_CONCURRENT_BROWSERS: z.coerce.number().int().positive().default(2),
  JOB_QUEUE_MAX: z.coerce.number().int().min(0).max(100).default(10),
  REDIS_URL: z.string().optional(),
  // Development only: lets the runner open private/loopback targets (e.g. your own local app). Ignored in production.
  ALLOW_PRIVATE_TARGETS: z.enum(['true','false']).default('false').transform((v) => v === 'true'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;
module.exports = { ...env, corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()) };
