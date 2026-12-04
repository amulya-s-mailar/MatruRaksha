import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { idbGet, idbSet } from './idb';
import type { LocalDb, SqlValue } from './types';

const FILE_KEY = 'matruraksha.sqlite';

export interface SqlJsOptions {
  /** URL of sql-wasm.wasm (browser). */
  wasmUrl?: string;
  /** WASM bytes (tests / Node). */
  wasmBinary?: ArrayBuffer;
  /** Persist to IndexedDB (default true). */
  persist?: boolean;
  fileKey?: string;
}

/**
 * SQLite compiled to WebAssembly for the browser/PWA. The whole database file is written to IndexedDB
 * shortly after every change (and immediately on flush(), e.g. right after an SOS is stored).
 */
export async function openSqlJsDb(opts: SqlJsOptions = {}): Promise<LocalDb> {
  const SQL: SqlJsStatic = await initSqlJs(
    opts.wasmBinary ? { wasmBinary: opts.wasmBinary } : { locateFile: () => opts.wasmUrl ?? '/sql-wasm.wasm' },
  );
  const persist = opts.persist !== false;
  const key = opts.fileKey ?? FILE_KEY;
  const existing = persist ? await idbGet(key) : null;
  const db: Database = existing ? new SQL.Database(existing) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON');

  let depth = 0;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();

  const writeNow = async () => {
    if (!persist || !dirty) return;
    dirty = false;
    const bytes = db.export();
    writing = writing.then(() => idbSet(key, bytes));
    await writing;
  };
  const schedule = () => {
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void writeNow(), 250);
  };

  const api: LocalDb = {
    kind: 'sqljs',
    encrypted: false,
    async exec(sql, params) {
      db.run(sql, (params ?? []) as SqlValue[]);
      if (depth === 0) schedule();
      else dirty = true;
    },
    async query<T>(sql: string, params?: SqlValue[]) {
      const stmt = db.prepare(sql);
      try {
        stmt.bind((params ?? []) as SqlValue[]);
        const out: T[] = [];
        while (stmt.step()) out.push(stmt.getAsObject() as T);
        return out;
      } finally {
        stmt.free();
      }
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      if (depth > 0) return fn();
      depth++;
      db.run('BEGIN');
      try {
        const r = await fn();
        db.run('COMMIT');
        depth--;
        schedule();
        return r;
      } catch (e) {
        db.run('ROLLBACK');
        depth--;
        throw e;
      }
    },
    async flush() {
      if (timer) clearTimeout(timer);
      dirty = true;
      await writeNow();
    },
    async close() {
      await api.flush();
      db.close();
    },
  };

  if (persist && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void api.flush();
    });
    window.addEventListener('pagehide', () => void api.flush());
  }
  return api;
}
