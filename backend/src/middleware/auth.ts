import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@matruraksha/shared';
import { config } from '../config';
import { prisma } from '../database/prisma';
import { forbidden, unauthorized } from '../utils/errors';
import type { AuthContext } from '../types';

interface TokenPayload {
  sub: string;
  sid: string;
}

export function signToken(userId: string, sessionId: string, expiresAt: Date): string {
  return jwt.sign({ sub: userId, sid: sessionId } satisfies TokenPayload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
    issuer: 'matruraksha',
  });
}

/** Verifies JWT, checks the session has not been revoked/expired and the user is still ACTIVE. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized('MISSING_TOKEN');
  let payload: TokenPayload;
  try {
    payload = jwt.verify(header.slice(7), config.jwtSecret, { algorithms: ['HS256'], issuer: 'matruraksha' }) as TokenPayload;
  } catch {
    throw unauthorized('INVALID_TOKEN');
  }
  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
    include: { user: { include: { patient: { select: { id: true } }, ashaWorker: { select: { id: true } } } } },
  });
  if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt < new Date()) {
    throw unauthorized('SESSION_EXPIRED');
  }
  if (session.user.status !== 'ACTIVE') throw unauthorized(session.user.status === 'PENDING' ? 'ACCOUNT_PENDING' : 'ACCOUNT_DISABLED');
  const ctx: AuthContext = {
    userId: session.user.id,
    sessionId: session.id,
    role: session.user.role as Role,
    name: session.user.name,
    patientId: session.user.patient?.id ?? null,
    ashaWorkerId: session.user.ashaWorker?.id ?? null,
  };
  req.auth = ctx;
  next();
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (!roles.includes(req.auth.role)) throw forbidden('ROLE_NOT_ALLOWED');
    next();
  };
}

export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
