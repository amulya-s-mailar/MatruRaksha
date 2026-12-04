import 'dotenv/config';

function int(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) throw new Error(`Invalid integer env ${name}`);
  return n;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const jwtSecret = process.env.JWT_SECRET ?? '';
if (!jwtSecret || jwtSecret === 'change-me-to-a-long-random-secret' || jwtSecret.length < 32) {
  if (nodeEnv === 'production') throw new Error('JWT_SECRET must be set to a long random value in production');
}

export const config = {
  nodeEnv,
  isTest: nodeEnv === 'test',
  isProd: nodeEnv === 'production',
  port: int('PORT', 4000),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: jwtSecret || 'insecure-development-secret-change-me-0123456789',
  jwtTtlHours: int('JWT_TTL_HOURS', 168),
  sms: {
    provider: (process.env.SMS_PROVIDER ?? 'none') as 'none' | 'http',
    httpUrl: process.env.SMS_HTTP_URL ?? '',
    httpApiKey: process.env.SMS_HTTP_API_KEY ?? '',
    senderId: process.env.SMS_SENDER_ID ?? '',
    webhookSecret: process.env.SMS_WEBHOOK_SECRET ?? '',
  },
  fcmServiceAccountFile: process.env.FCM_SERVICE_ACCOUNT_FILE ?? '',
  delivery: {
    retryIntervalMs: int('DELIVERY_RETRY_INTERVAL_MS', 30000),
    maxAttempts: int('DELIVERY_MAX_ATTEMPTS', 5),
  },
};
