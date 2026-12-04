import { config } from './config';
import { createApp } from './app';
import { prisma } from './database/prisma';
import { runDeliveryRetries } from './modules/sos/service';
import { getPushProvider } from './services/providers/push';
import { getSmsProvider } from './services/providers/sms';
import { logger } from './utils/logger';

const app = createApp();
const server = app.listen(config.port, '0.0.0.0', () => {
  logger.info('server_started', { port: config.port, env: config.nodeEnv });
  const sms = getSmsProvider();
  const push = getPushProvider();
  if (!sms.configured) logger.warn('sms_provider_not_configured', { note: 'DEVELOPMENT FALLBACK: server-side SOS SMS will be recorded as FAILED, nothing is sent' });
  if (!push.configured) logger.warn('push_provider_not_configured', { note: 'Push notifications disabled; in-app alerts and device SMS still work' });
});

// Retry worker for failed (retryable) SOS deliveries.
let running = false;
const timer = setInterval(async () => {
  if (running) return;
  running = true;
  try {
    const n = await runDeliveryRetries();
    if (n) logger.info('delivery_retries', { count: n });
  } catch (e) {
    logger.error('delivery_retry_worker_failed', { message: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
  }
}, config.delivery.retryIntervalMs);

async function shutdown(signal: string) {
  logger.info('shutdown', { signal });
  clearInterval(timer);
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
