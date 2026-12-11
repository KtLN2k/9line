#!/usr/bin/env node
// Backup and restore drill, on the local D1 only (never touches Cloudflare).
//
// 1. Exports the local database (apps/web/.wrangler) as two .sql files, schema and data, the same way
//    docs/PRODUCTION.md backs up production with `wrangler d1 export --remote`.
// 2. Restores them, schema first, into a brand-new, empty local database in a temporary folder.
//    One combined export can't be restored as-is: `businesses` gained a column that references
//    `categories` (migration 0010), and the combined file inserts businesses before that table exists.
// 3. Compares every table's row count and the applied migrations between the two.
//
// Run from the repository root: `node scripts/backup-drill.mjs` (after `pnpm --filter @9line/web db:migrate`
// and, for real data to compare, `pnpm --filter @9line/web db:seed`). Exits 1 when anything differs.
// The production version of the drill, with the real commands, is in docs/PRODUCTION.md.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const web = resolve(import.meta.dirname, '..', 'apps', 'web');
const work = mkdtempSync(join(tmpdir(), '9line-drill-'));
const schema = join(work, 'schema.sql');
const data = join(work, 'data.sql');
const restored = join(work, 'restored');

function wrangler(args) {
  return execFileSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: web,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
}

function query(sql, persistTo) {
  const args = ['d1', 'execute', 'DB', '--local', '--json', '--command', sql];
  if (persistTo) args.push('--persist-to', persistTo);
  const out = wrangler(args);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}

function counts(persistTo) {
  const tables = query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    persistTo,
  ).map((r) => r.name);
  if (tables.length === 0) return new Map();
  // One row with a column per table (D1 rejects long UNION ALL chains).
  const sql = `SELECT ${tables.map((t) => `(SELECT COUNT(*) FROM "${t}") AS "${t}"`).join(', ')}`;
  return new Map(Object.entries(query(sql, persistTo)[0]));
}

try {
  const before = counts();
  if (before.size === 0) throw new Error('The local database is empty. Run db:migrate (and db:seed) first.');

  const started = Date.now();
  wrangler(['d1', 'export', 'DB', '--local', '--no-data', '--output', schema]);
  wrangler(['d1', 'export', 'DB', '--local', '--no-schema', '--output', data]);
  const exportMs = Date.now() - started;
  wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', restored, '--file', schema]);
  wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', restored, '--file', data]);
  const restoreMs = Date.now() - started - exportMs;

  const after = counts(restored);
  const problems = [];
  for (const [table, n] of before) {
    if (!after.has(table)) problems.push(`${table}: missing after restore`);
    else if (after.get(table) !== n) problems.push(`${table}: ${n} rows before, ${after.get(table)} after`);
  }
  for (const table of after.keys()) if (!before.has(table)) problems.push(`${table}: only in the restore`);

  const rows = [...before.values()].reduce((a, b) => a + b, 0);
  console.log(
    `Backup ${Math.round((statSync(schema).size + statSync(data).size) / 1024)} KB, ${before.size} tables, ${rows} rows. ` +
      `Export ${exportMs} ms, restore ${restoreMs} ms.`,
  );
  if (problems.length) {
    console.error(`Restore does not match:\n- ${problems.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log('Restore matches: every table has the same number of rows, migrations included.');
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
