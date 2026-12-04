import type { PushableEntity, SyncOp } from '@matruraksha/shared';
import { db } from '../db';
import { nowIso } from '../ids';

export interface OutboxRow {
  op_id: string;
  entity: PushableEntity;
  entity_id: string;
  op: 'upsert' | 'delete';
  payload: string;
  base_updated_at: string | null;
  created_at: string;
  attempts: number;
  last_error: string | null;
  status: 'pending' | 'inflight';
  next_attempt_at: string | null;
}

export async function pendingCount(): Promise<number> {
  const r = await db().query<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox`);
  return r[0]?.n ?? 0;
}

/** Takes due operations and marks them in-flight. Emergency records always go first. */
export async function takeBatch(limit = 100): Promise<OutboxRow[]> {
  const now = nowIso();
  const rows = await db().query<OutboxRow>(
    `SELECT * FROM outbox WHERE status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
     ORDER BY CASE entity WHEN 'emergencyEvent' THEN 0 WHEN 'emergencyDeliveryAttempt' THEN 1 WHEN 'checkin' THEN 2 ELSE 3 END, created_at ASC LIMIT ?`,
    [now, limit],
  );
  if (rows.length) await db().exec(`UPDATE outbox SET status = 'inflight' WHERE op_id IN (${rows.map(() => '?').join(',')})`, rows.map((r) => r.op_id));
  return rows;
}

export const toSyncOp = (r: OutboxRow): SyncOp => ({
  opId: r.op_id,
  entity: r.entity,
  op: r.op,
  entityId: r.entity_id,
  baseUpdatedAt: r.base_updated_at,
  payload: JSON.parse(r.payload) as Record<string, unknown>,
  clientCreatedAt: r.created_at,
});

export async function completeOp(opId: string): Promise<void> {
  await db().exec(`DELETE FROM outbox WHERE op_id = ?`, [opId]);
}

/** Network failure: put back with exponential backoff (5s, 10s, 20s … max 5 min). */
export async function failOps(opIds: string[], error: string): Promise<void> {
  for (const id of opIds) {
    const r = await db().query<{ attempts: number }>(`SELECT attempts FROM outbox WHERE op_id = ?`, [id]);
    const attempts = (r[0]?.attempts ?? 0) + 1;
    const delay = Math.min(300_000, 5000 * 2 ** (attempts - 1));
    await db().exec(`UPDATE outbox SET status = 'pending', attempts = ?, last_error = ?, next_attempt_at = ? WHERE op_id = ?`, [
      attempts,
      error.slice(0, 200),
      new Date(Date.now() + delay).toISOString(),
      id,
    ]);
  }
}

/** After a successful push, later queued edits of the same record must be based on the new server version. */
export async function rebasePending(entity: string, entityId: string, serverUpdatedAt: string): Promise<boolean> {
  const rows = await db().query<{ op_id: string }>(`SELECT op_id FROM outbox WHERE entity = ? AND entity_id = ? AND status = 'pending'`, [entity, entityId]);
  if (rows.length) await db().exec(`UPDATE outbox SET base_updated_at = ? WHERE entity = ? AND entity_id = ? AND status = 'pending'`, [serverUpdatedAt, entity, entityId]);
  return rows.length > 0;
}

/** On app start, anything left "inflight" by a crash is retried. */
export async function recoverInflight(): Promise<void> {
  await db().exec(`UPDATE outbox SET status = 'pending' WHERE status = 'inflight'`);
}

/** Retry now (user pressed "Sync now" or connectivity returned). */
export async function clearBackoff(): Promise<void> {
  await db().exec(`UPDATE outbox SET next_attempt_at = NULL WHERE status = 'pending'`);
}
