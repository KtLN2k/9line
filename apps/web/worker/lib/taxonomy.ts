import { AREAS, type BusinessCategory, baseCategory, type Taxonomy } from '@9line/shared';
import { ApiError } from './errors';

/**
 * Categories and service types for search. The eight fixed categories keep the `category` column;
 * categories the platform admin adds later are stored as 'other' with their own `category_key`.
 */
export async function resolveCategory(
  db: D1Database,
  input: { category: BusinessCategory; categoryKey?: string | null },
  /** The business being edited: its current category stays allowed even if the admin turned it off. */
  businessId?: string,
): Promise<{ category: BusinessCategory; categoryKey: string }> {
  // Older app builds send only the base category. Keep a custom category if that base stays the same.
  const current =
    businessId && input.categoryKey === undefined
      ? await db
          .prepare('SELECT category, category_key FROM businesses WHERE id = ?1')
          .bind(businessId)
          .first<{ category: string; category_key: string | null }>()
      : null;
  const key =
    input.categoryKey ??
    (current?.category === input.category ? current.category_key : null) ??
    input.category;
  const row = await db
    .prepare(
      `SELECT key FROM categories WHERE key = ?1 AND (is_active = 1
          OR EXISTS (SELECT 1 FROM businesses WHERE id = ?2 AND COALESCE(category_key, category) = ?1))`,
    )
    .bind(key, businessId ?? '')
    .first<{ key: string }>();
  if (!row) throw new ApiError('VALIDATION_FAILED', undefined, { category: 'invalid' });
  return { category: baseCategory(key), categoryKey: key };
}

/** A service may point to one active service type, or to none. */
export async function checkServiceType(
  db: D1Database,
  businessId: string,
  key: string | null | undefined,
): Promise<string | null> {
  if (!key) return null;
  const row = await db
    .prepare(
      `SELECT t.key FROM service_types t JOIN businesses b ON b.id = ?2
        WHERE t.key = ?1 AND t.is_active = 1 AND t.category_key = COALESCE(b.category_key, b.category)`,
    )
    .bind(key, businessId)
    .first<{ key: string }>();
  if (!row) throw new ApiError('VALIDATION_FAILED', undefined, { serviceTypeKey: 'invalid' });
  return row.key;
}

export async function searchEnabled(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(`SELECT enabled FROM feature_flags WHERE key = 'customer_search'`)
    .first<{ enabled: number }>();
  return row?.enabled === 1;
}

/** Active categories, service types and the fixed areas, in display order. */
export async function loadTaxonomy(db: D1Database): Promise<Taxonomy> {
  const [cats, types] = await db.batch<Record<string, string>>([
    db.prepare(
      'SELECT key, label_he AS label FROM categories WHERE is_active = 1 ORDER BY sort_order, label_he',
    ),
    db.prepare(
      `SELECT t.key, t.category_key AS categoryKey, t.label_he AS label FROM service_types t
         JOIN categories c ON c.key = t.category_key AND c.is_active = 1
        WHERE t.is_active = 1 ORDER BY t.sort_order, t.label_he`,
    ),
  ]);
  return {
    categories: (cats?.results ?? []) as Taxonomy['categories'],
    serviceTypes: (types?.results ?? []) as Taxonomy['serviceTypes'],
    areas: AREAS.map((a) => ({ key: a.key, label: a.label })),
  };
}
