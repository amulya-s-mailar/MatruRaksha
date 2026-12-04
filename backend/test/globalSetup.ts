import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Fresh, isolated SQLite database for every test run. Only the dedicated test file
 * (prisma/test.db) is removed — dev.db is never touched — then migrations are applied.
 */
export default function setup() {
  const dir = fileURLToPath(new URL('../prisma/', import.meta.url));
  for (const f of ['test.db', 'test.db-journal']) rmSync(dir + f, { force: true });
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: 'file:./test.db', PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
}
