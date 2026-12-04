import { PULLABLE_ENTITIES, type PullableEntity, type SyncPullResponse, type SyncPushResponse } from '@matruraksha/shared';
import { create } from 'zustand';
import { api, ApiError } from '../api';
import { markValidated, useSession } from '../auth/session';
import { db } from '../db';
import { uuid } from '../ids';
import { isOnline, onReconnect } from '../network';
import { invalidateLocal } from '../queryClient';
import { clearBackoff, completeOp, failOps, pendingCount, rebasePending, recoverInflight, takeBatch, toSyncOp } from '../store/outbox';
import { countByStatus, getRecord, markConflict, markRejected, putServerRecord } from '../store/records';
import { kvGet, kvSet } from '../store/kv';

export type SyncPhase = 'idle' | 'syncing' | 'error';

interface SyncState {
  phase: SyncPhase;
  lastSyncAt: string | null;
  lastError: string | null;
  pending: number;
  conflicts: number;
  refreshCounts: () => Promise<void>;
}

export const useSync = create<SyncState>((set) => ({
  phase: 'idle',
  lastSyncAt: null,
  lastError: null,
  pending: 0,
  conflicts: 0,
  refreshCounts: async () => {
    const [p, c] = await Promise.all([pendingCount(), countByStatus()]);
    set({ pending: p, conflicts: c.conflict + c.rejected, lastSyncAt: await kvGet<string | null>('lastSyncAt', null) });
  },
}));

type NewRecordsListener = (entity: PullableEntity, records: Array<Record<string, unknown> & { id: string }>) => void;
const newRecordListeners = new Set<NewRecordsListener>();
/** Notified about records that did not exist locally before a pull (e.g. a new SOS for the ASHA). */
export function onNewRecords(fn: NewRecordsListener): () => void {
  newRecordListeners.add(fn);
  return () => newRecordListeners.delete(fn);
}

export async function deviceId(): Promise<string> {
  let id = await kvGet<string | null>('deviceId', null);
  if (!id) {
    id = `dev-${uuid()}`;
    await kvSet('deviceId', id);
  }
  return id;
}

async function push(): Promise<void> {
  const dev = await deviceId();
  for (let round = 0; round < 20; round++) {
    const batch = await takeBatch(100);
    if (!batch.length) return;
    let res: SyncPushResponse;
    try {
      res = await api<SyncPushResponse>('/api/sync/push', { method: 'POST', body: { deviceId: dev, ops: batch.map(toSyncOp) }, timeoutMs: 30_000 });
    } catch (e) {
      await failOps(batch.map((b) => b.op_id), e instanceof ApiError ? e.code : 'unknown');
      throw e;
    }
    const byOp = new Map(res.results.map((r) => [r.opId, r]));
    for (const row of batch) {
      const r = byOp.get(row.op_id);
      if (!r) {
        await failOps([row.op_id], 'missing_result');
        continue;
      }
      await db().transaction(async () => {
        await completeOp(row.op_id);
        const server = r.serverRecord as (Record<string, unknown> & { id: string; updatedAt?: string }) | undefined;
        if (r.status === 'APPLIED' || r.status === 'DUPLICATE') {
          const morePending = server?.updatedAt ? await rebasePending(row.entity, row.entity_id, server.updatedAt) : false;
          if (server && !morePending) await putServerRecord(row.entity, server);
          else if (!server && !morePending) await db().exec(`UPDATE records SET sync_status = 'synced' WHERE entity = ? AND id = ?`, [row.entity, row.entity_id]);
        } else if (r.status === 'CONFLICT') {
          await markConflict(row.entity, row.entity_id, server ?? null);
        } else {
          await markRejected(row.entity, row.entity_id, r.error ?? 'REJECTED');
        }
      });
    }
  }
}

async function pull(): Promise<void> {
  const since = await kvGet<string | null>('syncCursor', null);
  const res = await api<SyncPullResponse>(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`, { timeoutMs: 60_000 });
  const fresh = new Map<PullableEntity, Array<Record<string, unknown> & { id: string }>>();
  await db().transaction(async () => {
    for (const entity of PULLABLE_ENTITIES) {
      const list = (res.records[entity] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>;
      for (const rec of list) {
        const local = await getRecord(entity, rec.id);
        if (!local) {
          if (!fresh.has(entity)) fresh.set(entity, []);
          fresh.get(entity)!.push(rec);
          await putServerRecord(entity, rec);
        } else if (local.syncStatus === 'synced' || local.syncStatus === 'rejected') {
          await putServerRecord(entity, rec);
        } else if (local.syncStatus === 'conflict') {
          await markConflict(entity, rec.id, rec); // keep the newest server copy for review
        }
        // 'pending': this phone has unsent edits — the push result (APPLIED / CONFLICT) decides.
      }
    }
  });
  await kvSet('syncCursor', res.serverTime);
  if (since) for (const [entity, recs] of fresh) newRecordListeners.forEach((l) => l(entity, recs));
}

let running: Promise<void> | null = null;

/** Push local changes, then pull server changes. Safe to call often; concurrent calls share one run. */
export function syncNow(opts: { force?: boolean } = {}): Promise<void> {
  if (running) return running;
  running = (async () => {
    const session = useSession.getState();
    if (!session.token || !isOnline()) {
      await useSync.getState().refreshCounts();
      return;
    }
    useSync.setState({ phase: 'syncing', lastError: null });
    try {
      if (opts.force) await clearBackoff();
      await push();
      await pull();
      const now = new Date().toISOString();
      await kvSet('lastSyncAt', now);
      await markValidated();
      useSync.setState({ phase: 'idle', lastSyncAt: now });
    } catch (e) {
      useSync.setState({ phase: 'error', lastError: e instanceof ApiError ? e.code : 'SYNC_FAILED' });
    } finally {
      await db().flush();
      await useSync.getState().refreshCounts();
      await invalidateLocal();
      running = null;
    }
  })();
  return running;
}

let timer: ReturnType<typeof setInterval> | null = null;
export async function startAutoSync(intervalMs = 60_000): Promise<void> {
  await recoverInflight();
  await useSync.getState().refreshCounts();
  if (timer) return;
  onReconnect(() => void syncNow({ force: true }));
  timer = setInterval(() => void syncNow(), intervalMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  void syncNow();
}

export function stopAutoSync() {
  if (timer) clearInterval(timer);
  timer = null;
}
