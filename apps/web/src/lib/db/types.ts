export type SqlValue = string | number | null;

/** Minimal async SQL interface implemented by sql.js (web/PWA) and Capacitor SQLite (Android). */
export interface LocalDb {
  readonly kind: 'sqljs' | 'native';
  readonly encrypted: boolean;
  exec(sql: string, params?: SqlValue[]): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs fn atomically. Nested calls join the outer transaction. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  /** Force durable write now (sql.js → IndexedDB). Native SQLite is durable on each statement. */
  flush(): Promise<void>;
  close(): Promise<void>;
}
