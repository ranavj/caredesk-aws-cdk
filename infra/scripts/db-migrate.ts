/**
 * Applies pending SQL migrations from db/migrations in file-name order.
 *
 * - Applied files are recorded in the schema_migrations table, so re-running is safe.
 * - Never edit a migration that has already been applied; add a new file instead.
 *
 * Usage: npm run db:migrate
 */
import { readdirSync, readFileSync } from 'fs';
import * as path from 'path';
import { sqlRunner, stackOutputs, STATEFUL_STACK } from './lib/admin-db';

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');

/** Splits a .sql file into statements (one per Data API call), dropping "--" comments. */
function statements(fileText: string): string[] {
  return fileText
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(/;\s*$/m)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main() {
  const out = await stackOutputs(STATEFUL_STACK);
  const sql = sqlRunner(out.DbClusterArn, out.DbSecretArn);

  await sql(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  const applied = new Set((await sql<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const pending = files.filter((f) => !applied.has(f));

  if (pending.length === 0) {
    console.log('No pending migrations.');
    return;
  }

  for (const file of pending) {
    console.log(`Applying ${file}`);
    for (const statement of statements(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'))) {
      await sql(statement);
    }
    await sql('INSERT INTO schema_migrations (name) VALUES (:name)', [{ name: 'name', value: { stringValue: file } }]);
  }
  console.log(`Done: ${pending.length} migration(s) applied.`);
}

main().catch((err) => {
  console.error(`Migration failed: ${(err as Error).name}: ${(err as Error).message}`);
  process.exit(1);
});
