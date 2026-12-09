import { type BusinessCategory, type PublicBusiness, validateSlug } from '@9line/shared';

interface BusinessRow {
  id: string;
  slug: string;
  name: string;
  category: BusinessCategory;
  timezone: string;
  is_demo: number;
  booking_enabled: number;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  instagram: string | null;
  website: string | null;
}

interface ServiceRow {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_agorot: number;
  price_is_from: number;
}

interface HoursRow {
  weekday: number;
  start_minute: number;
  end_minute: number;
}

/**
 * Load a business for public display. Only `published` businesses are visible;
 * draft, suspended and closed businesses are indistinguishable from "not found".
 */
export async function getPublishedBusiness(db: D1Database, rawSlug: string): Promise<PublicBusiness | null> {
  const parsed = validateSlug(rawSlug);
  if (!parsed.ok) return null;

  const business = await db
    .prepare(
      `SELECT b.id, b.slug, b.name, b.category, b.timezone, b.is_demo, b.booking_enabled,
              p.description, p.address, p.city, p.phone, p.instagram, p.website
         FROM businesses b
         LEFT JOIN business_profiles p ON p.business_id = b.id
        WHERE b.slug = ?1 AND b.status = 'published'`,
    )
    .bind(parsed.slug)
    .first<BusinessRow>();
  if (!business) return null;

  const [services, hours] = await db.batch<ServiceRow | HoursRow>([
    db
      .prepare(
        `SELECT id, name, description, duration_minutes, price_agorot, price_is_from
           FROM services
          WHERE business_id = ?1 AND is_active = 1 AND archived_at IS NULL
          ORDER BY sort_order, name`,
      )
      .bind(business.id),
    db
      .prepare(
        `SELECT weekday, start_minute, end_minute
           FROM weekly_hours
          WHERE business_id = ?1 AND staff_id IS NULL
          ORDER BY weekday, start_minute`,
      )
      .bind(business.id),
  ]);

  return {
    slug: business.slug,
    name: business.name,
    category: business.category,
    description: business.description,
    timezone: business.timezone,
    address: business.address,
    city: business.city,
    phone: business.phone,
    instagram: business.instagram,
    website: business.website,
    isDemo: business.is_demo === 1,
    bookingEnabled: business.booking_enabled === 1,
    services: ((services?.results ?? []) as ServiceRow[]).map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      durationMinutes: s.duration_minutes,
      priceAgorot: s.price_agorot,
      priceIsFrom: s.price_is_from === 1,
    })),
    hours: ((hours?.results ?? []) as HoursRow[]).map((h) => ({
      weekday: h.weekday,
      startMinute: h.start_minute,
      endMinute: h.end_minute,
    })),
  };
}
