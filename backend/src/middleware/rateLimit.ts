import rateLimit from 'express-rate-limit';
import { config } from '../config';

const json = (code: string) => ({ error: { code, message: 'Too many requests, please slow down' } });

/** Brute-force protection for login/register. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: json('RATE_LIMITED'),
});

/** General API limit. SOS routes use a separate, very generous limiter — an emergency must never be throttled by normal traffic. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: config.isTest ? 10000 : 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: json('RATE_LIMITED'),
});

export const sosLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: json('RATE_LIMITED'),
});
