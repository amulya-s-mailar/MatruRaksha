import { db } from '../db';

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const rows = await db().query<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
  if (!rows[0]) return fallback;
  try {
    return JSON.parse(rows[0].value) as T;
  } catch {
    return fallback;
  }
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await db().exec('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
}

export async function kvDelete(key: string): Promise<void> {
  await db().exec('DELETE FROM kv WHERE key = ?', [key]);
}
