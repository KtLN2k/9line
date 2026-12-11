import { areaLabel, SearchQuery, type SearchResult, SuggestionInput } from '@9line/shared';
import { Hono } from 'hono';
import { newId } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { body } from '../lib/http';
import { rateLimit } from '../lib/ratelimit';
import { loadTaxonomy, searchEnabled } from '../lib/taxonomy';
import type { AppEnv } from '../lib/types';

/**
 * Customer search: find a business by category, service type and area. Off until the platform admin
 * turns on the `customer_search` flag; while off, the results endpoint answers 404 and the page says so.
 * Only public page data is returned, never anything about customers or bookings.
 */
export const search = new Hono<AppEnv>();

const PAGE_SIZE = 20;

search.get('/taxonomy', async (c) => {
  const [enabled, taxonomy] = await Promise.all([searchEnabled(c.env.DB), loadTaxonomy(c.env.DB)]);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({ enabled, ...taxonomy });
});

search.get('/search', async (c) => {
  if (!(await searchEnabled(c.env.DB))) throw new ApiError('NOT_FOUND');
  await rateLimit(c, 'search', { limit: 120, windowSeconds: 300 });
  const parsed = SearchQuery.safeParse(c.req.query());
  if (!parsed.success) throw new ApiError('VALIDATION_FAILED');
  const q = parsed.data;
  const since = Date.now() - 60 * 86_400_000;
  // Order: pages that are filled in and in use first, then by name. No paid placement.
  const { results } = await c.env.DB.prepare(
    `SELECT b.slug, b.name, cat.label_he AS categoryLabel,
            p.city, p.area, p.description, p.logo_media_id AS logoId,
            (SELECT group_concat(label_he, '|') FROM (
               SELECT DISTINCT t.label_he FROM services s JOIN service_types t ON t.key = s.service_type_key
                WHERE s.business_id = b.id AND s.is_active = 1 AND s.archived_at IS NULL
                  AND t.is_active = 1 AND t.category_key = cat.key
                ORDER BY t.sort_order)) AS types,
            ((p.logo_media_id IS NOT NULL) + (p.cover_media_id IS NOT NULL) + (p.description IS NOT NULL)
              + ((SELECT COUNT(*) FROM services s WHERE s.business_id = b.id AND s.is_active = 1 AND s.archived_at IS NULL) >= 3)
              + 2 * EXISTS (SELECT 1 FROM bookings k WHERE k.business_id = b.id AND k.created_at >= ?5)) AS score
       FROM businesses b JOIN categories cat ON cat.key = COALESCE(b.category_key, b.category) AND cat.is_active = 1
        LEFT JOIN business_profiles p ON p.business_id = b.id
      WHERE b.status = 'published' AND b.is_demo = 0 AND b.booking_enabled = 1 AND b.search_listed = 1
        AND cat.key = ?1
        AND (?2 IS NULL OR p.area = ?2)
        AND (?3 IS NULL OR EXISTS (SELECT 1 FROM services s JOIN service_types t ON t.key = s.service_type_key
                                    WHERE s.business_id = b.id AND t.key = ?3 AND t.category_key = cat.key
                                      AND t.is_active = 1 AND s.is_active = 1 AND s.archived_at IS NULL))
      ORDER BY score DESC, b.name, b.slug
      LIMIT ?4 OFFSET ?6`,
  )
    .bind(q.category, q.area ?? null, q.serviceType ?? null, PAGE_SIZE + 1, since, (q.page - 1) * PAGE_SIZE)
    .all<{
      slug: string;
      name: string;
      categoryLabel: string;
      city: string | null;
      area: string | null;
      description: string | null;
      logoId: string | null;
      types: string | null;
    }>();
  const businesses: SearchResult[] = results.slice(0, PAGE_SIZE).map((r) => ({
    slug: r.slug,
    name: r.name,
    categoryLabel: r.categoryLabel,
    city: r.city,
    area: areaLabel(r.area),
    description: r.description ? r.description.slice(0, 160) : null,
    logoUrl: r.logoId ? `/api/v1/media/${r.logoId}` : null,
    serviceTypes: r.types ? r.types.split('|').slice(0, 4) : [],
  }));
  c.header('Cache-Control', 'no-store');
  return c.json({ businesses, page: q.page, hasMore: results.length > PAGE_SIZE });
});

/** Suggest a category or service type that is missing. Open to owners and visitors; no contact details. */
search.post('/suggestions', async (c) => {
  await rateLimit(c, 'suggestion', { limit: 5, windowSeconds: 3600 });
  const input = await body(c, SuggestionInput);
  if (input.website) return c.json({ ok: true }, 201);
  if (input.kind === 'service_type' && !input.categoryKey)
    throw new ApiError('VALIDATION_FAILED', undefined, { categoryKey: 'required' });
  if (input.categoryKey) {
    const cat = await c.env.DB.prepare('SELECT key FROM categories WHERE key = ?1')
      .bind(input.categoryKey)
      .first();
    if (!cat) throw new ApiError('VALIDATION_FAILED', undefined, { categoryKey: 'invalid' });
  }
  const user = c.get('user');
  await c.env.DB.prepare(
    `INSERT INTO taxonomy_suggestions (id, kind, category_key, label, note, source, user_id, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
  )
    .bind(
      newId(),
      input.kind,
      input.categoryKey ?? null,
      input.label,
      input.note,
      user ? 'owner' : 'visitor',
      user?.id ?? null,
      Date.now(),
    )
    .run();
  return c.json({ ok: true }, 201);
});
