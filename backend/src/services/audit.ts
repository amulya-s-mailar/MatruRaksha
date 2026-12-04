import { prisma } from '../database/prisma';
import { logger } from '../utils/logger';
import type { AuthContext } from '../types';

/**
 * Audit trail of who did what to which record. Metadata must never include medical details.
 * Failures are logged but never block the user action (especially SOS).
 */
export async function audit(
  actor: Pick<AuthContext, 'userId' | 'role'> | null,
  action: string,
  entity?: string,
  entityId?: string | null,
  metadata?: Record<string, string | number | boolean | null>,
  ip?: string,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actor?.userId ?? null,
        actorRole: actor?.role ?? null,
        action,
        entity: entity ?? null,
        entityId: entityId ?? null,
        ip: ip ?? null,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    });
  } catch (e) {
    logger.warn('audit_write_failed', { action, message: e instanceof Error ? e.message : String(e) });
  }
}
