import { isNative } from '../platform';
import { migrate } from './schema';
import type { LocalDb } from './types';

let instance: LocalDb | null = null;
let opening: Promise<LocalDb> | null = null;

export async function initDb(factory?: () => Promise<LocalDb>): Promise<LocalDb> {
  if (instance) return instance;
  if (!opening) {
    opening = (async () => {
      let db: LocalDb;
      if (factory) db = await factory();
      else if (isNative()) db = await (await import('./native')).openNativeDb();
      else {
        const { openSqlJsDb } = await import('./sqljs');
        const wasmUrl = (await import('sql.js/dist/sql-wasm.wasm?url')).default;
        db = await openSqlJsDb({ wasmUrl });
      }
      await migrate(db);
      instance = db;
      return db;
    })();
  }
  return opening;
}

export function db(): LocalDb {
  if (!instance) throw new Error('Local database not initialised');
  return instance;
}

/** Tests only. */
export async function resetDbForTests(): Promise<void> {
  if (instance) await instance.close();
  instance = null;
  opening = null;
}

export type { LocalDb } from './types';
