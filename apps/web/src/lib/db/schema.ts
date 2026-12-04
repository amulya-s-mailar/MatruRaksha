/**
 * Local (on-device) schema. Records are stored as JSON documents keyed by (entity, id) — a replica of
 * the server's normalised data that the server re-validates on every push. Each record keeps its own
 * sync metadata so the UI can always say whether it is saved only on the phone or confirmed by the server.
 */
export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS records (
      entity TEXT NOT NULL,
      id TEXT NOT NULL,
      patient_id TEXT,
      parent_id TEXT,
      data TEXT NOT NULL,
      sort_at TEXT,
      sync_status TEXT NOT NULL,
      server_updated_at TEXT,
      conflict_data TEXT,
      sync_error TEXT,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      local_updated_at TEXT NOT NULL,
      PRIMARY KEY (entity, id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_records_patient ON records (entity, patient_id, sort_at)`,
    `CREATE INDEX IF NOT EXISTS idx_records_parent ON records (entity, parent_id)`,
    `CREATE INDEX IF NOT EXISTS idx_records_sync ON records (sync_status)`,
    `CREATE TABLE IF NOT EXISTS outbox (
      op_id TEXT PRIMARY KEY NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      op TEXT NOT NULL,
      payload TEXT NOT NULL,
      base_updated_at TEXT,
      created_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      next_attempt_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_outbox_status ON outbox (status, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_outbox_entity ON outbox (entity, entity_id)`,
    `CREATE TABLE IF NOT EXISTS audio (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      question TEXT NOT NULL,
      mime TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ],
];

export async function migrate(db: import('./types').LocalDb): Promise<void> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)`);
  const rows = await db.query<{ version: number }>(`SELECT version FROM schema_version LIMIT 1`);
  const current = rows[0]?.version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.transaction(async () => {
      for (const stmt of MIGRATIONS[v]!) await db.exec(stmt);
      if (v === 0 && current === 0) await db.exec(`INSERT INTO schema_version (version) VALUES (1)`);
      else await db.exec(`UPDATE schema_version SET version = ?`, [v + 1]);
    });
  }
}
