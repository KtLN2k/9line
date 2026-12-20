import {
  type BusinessCategory,
  GALLERY_LIMIT,
  type PublicBusiness,
  type PublicProduct,
  parseTheme,
  validateSlug,
} from '@9line/shared';
import { ensureProductSchema } from './product-schema';

interface BusinessRow {
  id: string;
  slug: string;
  name: string;
  category: BusinessCategory;
  timezone: string;
  is_demo: number;
  booking_enabled: number;
  cancel_window_minutes: number;
  approval_required: number;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  whatsapp: string | null;
  public_email: string | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  website: string | null;
  cancellation_policy: string | null;
  logo_media_id: string | null;
  cover_media_id: string | null;
  theme_json: string | null;
  status: string;
  category_label: string | null;
}

/** Business id for a published slug (draft/suspended/closed ⇒ null). */
export async function publishedBusinessId(db: D1Database, rawSlug: string): Promise<string | null> {
  const parsed = validateSlug(rawSlug);
  if (!parsed.ok) return null;
  const row = await db
    .prepare(`SELECT id FROM businesses WHERE slug = ?1 AND status = 'published'`)
    .bind(parsed.slug)
    .first<{ id: string }>();
  return row?.id ?? null;
}

/**
 * Load a business for public display. Only `published` businesses are visible;
 * draft, suspended and closed businesses are indistinguishable from "not found".
 */
export async function getPublishedBusiness(
  db: D1Database,
  rawSlug: string,
  /** A signed-in member of the business may preview its draft page. Nobody else can tell it exists. */
  previewUserId: string | null = null,
): Promise<PublicBusiness | null> {
  const parsed = validateSlug(rawSlug);
  if (!parsed.ok) return null;

  const b = await db
    .prepare(
      `SELECT b.id, b.slug, b.name, b.category, b.timezone, b.status, b.is_demo, b.booking_enabled, b.cancel_window_minutes, b.approval_required,
              p.description, p.address, p.city, p.phone, p.whatsapp, p.public_email, p.instagram, p.facebook, p.tiktok, p.website,
              p.cancellation_policy, p.logo_media_id, p.cover_media_id, p.theme_json,
              (SELECT label_he FROM categories c WHERE c.key = b.category_key AND b.category_key != b.category) AS category_label
         FROM businesses b
         LEFT JOIN business_profiles p ON p.business_id = b.id
        WHERE b.slug = ?1 AND (b.status = 'published' OR (?2 IS NOT NULL AND b.status = 'draft'
              AND EXISTS (SELECT 1 FROM memberships m WHERE m.business_id = b.id AND m.user_id = ?2)))`,
    )
    .bind(parsed.slug, previewUserId)
    .first<BusinessRow>();
  if (!b) return null;

  await ensureProductSchema(db);
  const [services, hours, media, staff, products, assignments] = await db.batch<
    Record<string, string | number | null>
  >([
    db
      .prepare(
        `SELECT id, name, description, duration_minutes, price_agorot, price_is_from, image_media_id, combinable
           FROM services
          WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL
          ORDER BY sort_order, name`,
      )
      .bind(b.id),
    db
      .prepare(
        `SELECT weekday, start_minute, end_minute
           FROM weekly_hours
          WHERE business_id = ?1 AND staff_id IS NULL
          ORDER BY weekday, start_minute`,
      )
      .bind(b.id),
    db
      .prepare(
        `SELECT id, kind, alt_he, width, height, shown FROM media WHERE business_id = ?1 AND deleted_at IS NULL ORDER BY sort_order, created_at`,
      )
      .bind(b.id),
    db
      .prepare(
        `SELECT s.id, s.display_name, s.title, p.updated_at AS photo_version FROM staff s
           LEFT JOIN staff_photos p ON p.staff_id = s.id
          WHERE s.business_id = ?1 AND s.is_active = 1 AND s.archived_at IS NULL ORDER BY s.sort_order, s.created_at`,
      )
      .bind(b.id),
    db
      .prepare(`SELECT id, name, description, price_agorot AS priceAgorot, photo_version AS photoVersion
        FROM products WHERE business_id=?1 AND shown=1 ORDER BY created_at DESC, id`)
      .bind(b.id),
    db.prepare('SELECT staff_id, service_id FROM staff_services WHERE business_id=?1').bind(b.id),
  ]);
  const allowed = new Map<string, string[]>();
  const visible = new Set(services?.results.map((s) => s.id));
  for (const row of assignments?.results ?? []) {
    const id = row.staff_id as string;
    const ids = allowed.get(id) ?? [];
    // A restricted member whose services are all inactive must remain restricted.
    if (visible.has(row.service_id)) ids.push(row.service_id as string);
    allowed.set(id, ids);
  }
  const mediaRows = (media?.results ?? []) as {
    id: string;
    kind: string;
    alt_he: string;
    width: number | null;
    height: number | null;
    shown: number;
  }[];
  const pick = (id: string | null) => {
    const m = id ? mediaRows.find((x) => x.id === id) : undefined;
    return m ? { id: m.id, alt: m.alt_he } : null;
  };

  return {
    slug: b.slug,
    name: b.name,
    category: b.category,
    // Only for a category the admin added later; the fixed ones keep their app labels.
    categoryLabel: b.category_label,
    description: b.description,
    timezone: b.timezone,
    address: b.address,
    city: b.city,
    phone: b.phone,
    whatsapp: b.whatsapp,
    publicEmail: b.public_email,
    instagram: b.instagram,
    facebook: b.facebook,
    tiktok: b.tiktok,
    website: b.website,
    cancellationPolicy: b.cancellation_policy,
    cancelWindowMinutes: b.cancel_window_minutes,
    approvalRequired: b.approval_required === 1,
    isDemo: b.is_demo === 1,
    // Demo businesses are display-only: their calendar must never fill with real people's bookings.
    bookingEnabled: b.booking_enabled === 1 && b.is_demo === 0 && b.status === 'published',
    isPreview: b.status !== 'published',
    logo: pick(b.logo_media_id),
    cover: pick(b.cover_media_id),
    // Only the photos the owner chose to show, never more than the limit.
    gallery: mediaRows
      .filter((m) => m.kind === 'gallery' && m.shown === 1)
      .slice(0, GALLERY_LIMIT)
      .map((m) => ({ id: m.id, alt: m.alt_he, width: m.width, height: m.height })),
    sandbox: false,
    theme: parseTheme(b.theme_json),
    products: (products?.results ?? []) as PublicProduct[],
    staff: (
      (staff?.results ?? []) as {
        id: string;
        display_name: string;
        title: string | null;
        photo_version: number | null;
      }[]
    ).map((s) => ({
      id: s.id,
      name: s.display_name,
      serviceIds: allowed.get(s.id),
      title: s.title || null,
      photo: s.photo_version ? `/api/v1/staff-photo/${s.id}?v=${s.photo_version}` : null,
    })),
    services: (
      (services?.results ?? []) as {
        id: string;
        name: string;
        description: string | null;
        duration_minutes: number;
        price_agorot: number;
        price_is_from: number;
        image_media_id: string | null;
        combinable: number;
      }[]
    ).map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      durationMinutes: s.duration_minutes,
      priceAgorot: s.price_agorot,
      priceIsFrom: s.price_is_from === 1,
      image: pick(s.image_media_id),
      combinable: s.combinable === 1,
    })),
    hours: ((hours?.results ?? []) as { weekday: number; start_minute: number; end_minute: number }[]).map(
      (h) => ({
        weekday: h.weekday,
        startMinute: h.start_minute,
        endMinute: h.end_minute,
      }),
    ),
  };
}
