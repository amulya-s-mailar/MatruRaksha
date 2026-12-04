/**
 * Minimal structured logger. NEVER pass request bodies, symptoms, names or phone numbers here.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
const quiet = process.env.NODE_ENV === 'test';

function log(level: Level, msg: string, meta?: Record<string, unknown>) {
  if (quiet && level !== 'error') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...meta });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (m: string, meta?: Record<string, unknown>) => log('debug', m, meta),
  info: (m: string, meta?: Record<string, unknown>) => log('info', m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => log('warn', m, meta),
  error: (m: string, meta?: Record<string, unknown>) => log('error', m, meta),
};
