import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { LocalDb, SqlValue } from './types';

const DB_NAME = 'matruraksha';

function randomSecret(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Native SQLite on Android (SQLCipher-encrypted). The passphrase is generated per install and stored by
 * the plugin in Android's encrypted shared preferences (Android Keystore-backed) — it never leaves the device.
 * If encryption cannot be initialised on a device, the database opens unencrypted so the app (and SOS)
 * still works; Settings shows that the local store is not encrypted.
 */
export async function openNativeDb(): Promise<LocalDb> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  let encrypted = true;
  try {
    const stored = (await sqlite.isSecretStored()).result;
    if (!stored) await sqlite.setEncryptionSecret(randomSecret());
  } catch {
    encrypted = false;
  }

  const open = async (enc: boolean): Promise<SQLiteDBConnection> => {
    const consistent = (await sqlite.checkConnectionsConsistency()).result;
    const exists = (await sqlite.isConnection(DB_NAME, false)).result;
    const conn = consistent && exists ? await sqlite.retrieveConnection(DB_NAME, false) : await sqlite.createConnection(DB_NAME, enc, enc ? 'secret' : 'no-encryption', 1, false);
    await conn.open();
    return conn;
  };

  let conn: SQLiteDBConnection;
  try {
    conn = await open(encrypted);
  } catch {
    encrypted = false;
    try {
      await sqlite.closeConnection(DB_NAME, false);
    } catch {
      /* not open */
    }
    conn = await open(false);
  }

  let depth = 0;
  const api: LocalDb = {
    kind: 'native',
    encrypted,
    async exec(sql, params) {
      if (params && params.length) await conn.run(sql, params as SqlValue[], false);
      else await conn.execute(sql, false);
    },
    async query<T>(sql: string, params?: SqlValue[]) {
      const res = await conn.query(sql, (params ?? []) as SqlValue[]);
      return (res.values ?? []) as T[];
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      if (depth > 0) return fn();
      depth++;
      await conn.beginTransaction();
      try {
        const r = await fn();
        await conn.commitTransaction();
        return r;
      } catch (e) {
        await conn.rollbackTransaction();
        throw e;
      } finally {
        depth--;
      }
    },
    async flush() {
      /* each statement is durable */
    },
    async close() {
      await sqlite.closeConnection(DB_NAME, false);
    },
  };
  return api;
}
