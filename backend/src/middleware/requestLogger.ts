import type { RequestHandler } from 'express';
import { logger } from '../utils/logger';

/** Logs method, route, status and duration only — never bodies or query strings (which may hold PII). */
export const requestLogger: RequestHandler = (req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    logger.info('http', {
      method: req.method,
      path: req.baseUrl + (req.route?.path ?? req.path),
      status: res.statusCode,
      ms: Math.round(ms),
      user: req.auth?.userId,
    });
  });
  next();
};
