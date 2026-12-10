import { getZonedParts, toIsoDate } from '@9line/shared';

/**
 * Privacy-preserving counters for business pages. Each event only adds 1 to a daily total per
 * business, metric and device class. Nothing about the visitor is stored: no IP, no cookie,
 * no user agent, no customer details, no identifier that links two events together.
 */
export const ANALYTICS_METRICS = ['page_view', 'booking_started', 'booking_completed'] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];
export type Device = 'mobile' | 'desktop';

/** Analytics days follow the platform's home time zone, so a day matches the owner's day. */
export const ANALYTICS_TZ = 'Asia/Jerusalem';

export function analyticsDay(utcMs: number): string {
  return toIsoDate(getZonedParts(utcMs, ANALYTICS_TZ));
}

/** Coarse device class from the user agent, which is read here and never stored. */
export function deviceOf(userAgent: string | undefined): Device {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(userAgent ?? '') ? 'mobile' : 'desktop';
}

export function countStmt(
  db: D1Database,
  businessId: string,
  metric: AnalyticsMetric,
  device: Device,
  now: number,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO daily_analytics (day, business_id, metric, dimension, value) VALUES (?1, ?2, ?3, ?4, 1)
       ON CONFLICT (day, business_id, metric, dimension) DO UPDATE SET value = value + 1`,
    )
    .bind(analyticsDay(now), businessId, metric, device);
}

export interface AnalyticsSummary {
  days: number;
  totals: Record<AnalyticsMetric, number>;
  byDevice: Record<Device, Record<AnalyticsMetric, number>>;
  /** Completed bookings per page view, 0–1; null when there were no views. */
  conversion: number | null;
  series: { day: string; page_view: number; booking_completed: number }[];
}

function zeroes(): Record<AnalyticsMetric, number> {
  return { page_view: 0, booking_started: 0, booking_completed: 0 };
}

/** Totals over the last `days` days (today included); `businessId` null = all businesses. */
export async function summarize(
  db: D1Database,
  businessId: string | null,
  days: number,
  now: number,
): Promise<AnalyticsSummary> {
  const from = analyticsDay(now - (days - 1) * 86_400_000);
  const { results } = await db
    .prepare(
      `SELECT day, metric, dimension, SUM(value) AS value FROM daily_analytics
        WHERE day >= ?1 AND (?2 IS NULL OR business_id = ?2) AND metric IN ('page_view', 'booking_started', 'booking_completed')
        GROUP BY day, metric, dimension ORDER BY day`,
    )
    .bind(from, businessId)
    .all<{ day: string; metric: AnalyticsMetric; dimension: string; value: number }>();
  const totals = zeroes();
  const byDevice: AnalyticsSummary['byDevice'] = { mobile: zeroes(), desktop: zeroes() };
  const perDay = new Map<string, { page_view: number; booking_completed: number }>();
  for (const r of results) {
    totals[r.metric] += r.value;
    if (r.dimension === 'mobile' || r.dimension === 'desktop') byDevice[r.dimension][r.metric] += r.value;
    if (r.metric === 'booking_started') continue;
    const d = perDay.get(r.day) ?? { page_view: 0, booking_completed: 0 };
    d[r.metric] += r.value;
    perDay.set(r.day, d);
  }
  const series = Array.from({ length: days }, (_, i) => {
    const day = analyticsDay(now - (days - 1 - i) * 86_400_000);
    return { day, ...(perDay.get(day) ?? { page_view: 0, booking_completed: 0 }) };
  });
  return {
    days,
    totals,
    byDevice,
    conversion: totals.page_view ? totals.booking_completed / totals.page_view : null,
    series,
  };
}
