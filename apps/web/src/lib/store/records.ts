import type { PullableEntity, PushableEntity } from '@matruraksha/shared';
import { db } from '../db';
import { nowIso, uuid } from '../ids';

export type SyncStatus = 'pending' | 'synced' | 'conflict' | 'rejected';

export interface LocalRecord<T = Record<string, unknown>> {
  entity: PullableEntity;
  id: string;
  patientId: string | null;
  parentId: string | null;
  data: T;
  sortAt: string | null;
  syncStatus: SyncStatus;
  serverUpdatedAt: string | null;
  conflictData: T | null;
  syncError: string | null;
  deleted: boolean;
  createdAt: string;
  localUpdatedAt: string;
}

interface Row {
  entity: string;
  id: string;
  patient_id: string | null;
  parent_id: string | null;
  data: string;
  sort_at: string | null;
  sync_status: string;
  server_updated_at: string | null;
  conflict_data: string | null;
  sync_error: string | null;
  deleted: number;
  created_at: string;
  local_updated_at: string;
}

const toRecord = <T>(r: Row): LocalRecord<T> => ({
  entity: r.entity as PullableEntity,
  id: r.id,
  patientId: r.patient_id,
  parentId: r.parent_id,
  data: JSON.parse(r.data) as T,
  sortAt: r.sort_at,
  syncStatus: r.sync_status as SyncStatus,
  serverUpdatedAt: r.server_updated_at,
  conflictData: r.conflict_data ? (JSON.parse(r.conflict_data) as T) : null,
  syncError: r.sync_error,
  deleted: r.deleted === 1,
  createdAt: r.created_at,
  localUpdatedAt: r.local_updated_at,
});

/** Where each entity's patient / parent ids and sort timestamp live in the record. */
export function recordKeys(entity: PullableEntity, d: Record<string, unknown>): { patientId: string | null; parentId: string | null; sortAt: string | null } {
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : null);
  switch (entity) {
    case 'patient':
      return { patientId: s('id'), parentId: null, sortAt: s('name') };
    case 'checkin':
      return { patientId: s('patientId'), parentId: null, sortAt: s('recordedAt') };
    case 'emergencyEvent':
      return { patientId: s('patientId'), parentId: null, sortAt: s('triggeredAt') };
    case 'emergencyDeliveryAttempt':
      return { patientId: null, parentId: s('emergencyEventId'), sortAt: s('createdAt') };
    case 'reminder':
      return { patientId: s('patientId'), parentId: null, sortAt: s('nextDueAt') };
    case 'reminderLog':
      return { patientId: s('patientId'), parentId: s('reminderId'), sortAt: s('at') };
    case 'ashaVisit':
      return { patientId: s('patientId'), parentId: null, sortAt: s('visitDate') };
    case 'referral':
      return { patientId: s('patientId'), parentId: null, sortAt: s('referredAt') };
    case 'message':
      return { patientId: s('patientId'), parentId: null, sortAt: s('sentAt') };
    case 'ancVisit':
      return { patientId: s('patientId'), parentId: null, sortAt: s('scheduledDate') ?? s('completedDate') };
    case 'vaccination':
      return { patientId: s('patientId'), parentId: null, sortAt: s('dueDate') ?? s('givenDate') };
    case 'pmsmaVisit':
      return { patientId: s('patientId'), parentId: null, sortAt: s('scheduledDate') };
    case 'notification':
      return { patientId: null, parentId: s('userId'), sortAt: s('createdAt') };
    case 'hospital':
    case 'ashaWorker':
      return { patientId: null, parentId: null, sortAt: s('name') };
    default:
      return { patientId: s('patientId'), parentId: null, sortAt: s('createdAt') };
  }
}

export async function getRecord<T>(entity: PullableEntity, id: string): Promise<LocalRecord<T> | null> {
  const rows = await db().query<Row>('SELECT * FROM records WHERE entity = ? AND id = ?', [entity, id]);
  return rows[0] ? toRecord<T>(rows[0]) : null;
}

export interface ListOptions {
  patientId?: string;
  patientIds?: string[];
  parentId?: string;
  includeDeleted?: boolean;
  order?: 'asc' | 'desc';
  limit?: number;
}

export async function listRecords<T>(entity: PullableEntity, o: ListOptions = {}): Promise<Array<LocalRecord<T>>> {
  const where = ['entity = ?'];
  const params: Array<string | number> = [entity];
  if (o.patientId) {
    where.push('patient_id = ?');
    params.push(o.patientId);
  }
  if (o.patientIds) {
    if (o.patientIds.length === 0) return [];
    where.push(`patient_id IN (${o.patientIds.map(() => '?').join(',')})`);
    params.push(...o.patientIds);
  }
  if (o.parentId) {
    where.push('parent_id = ?');
    params.push(o.parentId);
  }
  if (!o.includeDeleted) where.push('deleted = 0');
  const sql = `SELECT * FROM records WHERE ${where.join(' AND ')} ORDER BY sort_at ${o.order === 'asc' ? 'ASC' : 'DESC'}${o.limit ? ` LIMIT ${Math.floor(o.limit)}` : ''}`;
  return (await db().query<Row>(sql, params)).map((r) => toRecord<T>(r));
}

/** Writes a record exactly as received from the server. */
export async function putServerRecord(entity: PullableEntity, data: Record<string, unknown> & { id: string }): Promise<void> {
  const k = recordKeys(entity, data);
  const now = nowIso();
  await db().exec(
    `INSERT INTO records (entity, id, patient_id, parent_id, data, sort_at, sync_status, server_updated_at, conflict_data, sync_error, deleted, created_at, local_updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'synced', ?, NULL, NULL, ?, ?, ?)
     ON CONFLICT(entity, id) DO UPDATE SET patient_id = excluded.patient_id, parent_id = excluded.parent_id, data = excluded.data,
       sort_at = excluded.sort_at, sync_status = 'synced', server_updated_at = excluded.server_updated_at, conflict_data = NULL,
       sync_error = NULL, deleted = excluded.deleted, local_updated_at = excluded.local_updated_at`,
    [entity, data.id, k.patientId, k.parentId, JSON.stringify(data), k.sortAt, (data.updatedAt as string) ?? null, data.deletedAt ? 1 : 0, now, now],
  );
}

export async function markConflict(entity: PullableEntity, id: string, serverData: unknown): Promise<void> {
  await db().exec(`UPDATE records SET sync_status = 'conflict', conflict_data = ? WHERE entity = ? AND id = ?`, [JSON.stringify(serverData), entity, id]);
}

export async function markRejected(entity: PullableEntity, id: string, error: string): Promise<void> {
  await db().exec(`UPDATE records SET sync_status = 'rejected', sync_error = ? WHERE entity = ? AND id = ?`, [error, entity, id]);
}

/**
 * Saves a change made on this device and queues it for the server (outbox pattern), atomically.
 * Consecutive edits to the same record before it is sent are coalesced into one operation.
 */
export async function saveLocal<T extends { id: string }>(
  entity: PushableEntity,
  data: T,
  opts: { op?: 'upsert' | 'delete'; enqueue?: boolean } = {},
): Promise<LocalRecord<T>> {
  const op = opts.op ?? 'upsert';
  const k = recordKeys(entity, data as unknown as Record<string, unknown>);
  const now = nowIso();
  await db().transaction(async () => {
    const existing = await getRecord<T>(entity, data.id);
    await db().exec(
      `INSERT INTO records (entity, id, patient_id, parent_id, data, sort_at, sync_status, server_updated_at, conflict_data, sync_error, deleted, created_at, local_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?, ?, ?)
       ON CONFLICT(entity, id) DO UPDATE SET patient_id = excluded.patient_id, parent_id = excluded.parent_id, data = excluded.data,
         sort_at = excluded.sort_at, sync_status = 'pending', sync_error = NULL, deleted = excluded.deleted, local_updated_at = excluded.local_updated_at`,
      [entity, data.id, k.patientId, k.parentId, JSON.stringify(data), k.sortAt, op === 'delete' ? 1 : 0, now, now],
    );
    if (opts.enqueue === false) return;
    const base = existing?.syncStatus === 'conflict' ? null : (existing?.serverUpdatedAt ?? null);
    const pending = await db().query<{ op_id: string }>(
      `SELECT op_id FROM outbox WHERE entity = ? AND entity_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
      [entity, data.id],
    );
    if (pending[0]) {
      await db().exec(`UPDATE outbox SET op = ?, payload = ? WHERE op_id = ?`, [op, JSON.stringify(data), pending[0].op_id]);
    } else {
      await db().exec(
        `INSERT INTO outbox (op_id, entity, entity_id, op, payload, base_updated_at, created_at, attempts, status) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'pending')`,
        [uuid(), entity, data.id, op, JSON.stringify(data), base, now],
      );
    }
  });
  return (await getRecord<T>(entity, data.id))!;
}

/** Resolve a conflict by keeping this phone's version: re-queue it based on the server version just seen. */
export async function resolveKeepMine(entity: PushableEntity, id: string): Promise<void> {
  const rec = await getRecord<Record<string, unknown> & { id: string }>(entity, id);
  if (!rec?.conflictData) return;
  const serverUpdatedAt = (rec.conflictData as { updatedAt?: string }).updatedAt ?? null;
  await db().transaction(async () => {
    await db().exec(`UPDATE records SET server_updated_at = ?, conflict_data = NULL, sync_status = 'pending' WHERE entity = ? AND id = ?`, [serverUpdatedAt, entity, id]);
    await db().exec(
      `INSERT INTO outbox (op_id, entity, entity_id, op, payload, base_updated_at, created_at, attempts, status) VALUES (?, ?, ?, 'upsert', ?, ?, ?, 0, 'pending')`,
      [uuid(), entity, id, JSON.stringify(rec.data), serverUpdatedAt, nowIso()],
    );
  });
}

export async function resolveKeepServer(entity: PullableEntity, id: string): Promise<void> {
  const rec = await getRecord<Record<string, unknown> & { id: string }>(entity, id);
  if (!rec?.conflictData) return;
  await putServerRecord(entity, rec.conflictData as Record<string, unknown> & { id: string });
}

export async function countByStatus(): Promise<{ pending: number; conflict: number; rejected: number }> {
  const rows = await db().query<{ s: string; n: number }>(`SELECT sync_status AS s, COUNT(*) AS n FROM records GROUP BY sync_status`);
  const get = (s: string) => rows.find((r) => r.s === s)?.n ?? 0;
  return { pending: get('pending'), conflict: get('conflict'), rejected: get('rejected') };
}

export async function listConflicts(): Promise<LocalRecord[]> {
  return (await db().query<Row>(`SELECT * FROM records WHERE sync_status IN ('conflict', 'rejected') ORDER BY local_updated_at DESC`)).map((r) => toRecord(r));
}

/** Clears all locally cached data (logout of a different user on a shared phone). */
export async function wipeLocalData(): Promise<void> {
  await db().transaction(async () => {
    await db().exec('DELETE FROM records');
    await db().exec('DELETE FROM outbox');
    await db().exec('DELETE FROM audio');
  });
  await db().flush();
}
