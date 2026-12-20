import migration from '../../../../migrations/0015_products.sql?raw';

// Workers Builds can roll out before Wrangler runs migrations. Bootstrap only the two
// additive, idempotent statements in 0015. The regular migration can still run later.
// Remember only completed checks per binding, never a promise tied to another request.
const ready = new WeakSet<D1Database>();

export async function ensureProductSchema(db: D1Database) {
  if (ready.has(db)) return;
  const existing = await db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='products'")
    .first();
  if (!existing) {
    const statements = migration
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    await db.batch(statements.map((sql) => db.prepare(sql)));
  }
  ready.add(db);
}
