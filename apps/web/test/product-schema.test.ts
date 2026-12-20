import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { ensureProductSchema } from '../worker/lib/product-schema';

it('initializes an older D1 binding without altering existing records or blocking the regular migration', async () => {
  const db = env.DB;
  // Isolated test binding only. Model a release with migration 0014 still active.
  await db.prepare('DROP TABLE products').run();
  await Promise.all([ensureProductSchema(db), ensureProductSchema(db)]);
  await db
    .prepare(`INSERT INTO products(id,business_id,name,price_agorot,created_at)
    SELECT 'p', id, 'מוצר', 1250, 1 FROM businesses LIMIT 1`)
    .run();
  const migration = env.TEST_MIGRATIONS.find((m) => m.name === '0015_products.sql');
  if (!migration) throw new Error('Missing product migration');
  await db.batch(migration.queries.map((q) => db.prepare(q)));
  expect(await db.prepare("SELECT price_agorot FROM products WHERE id='p'").first('price_agorot')).toBe(1250);
});
