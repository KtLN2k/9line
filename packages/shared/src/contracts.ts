import { z } from 'zod';

/** Shared API contracts. The Worker validates its output against these in tests; the SPA parses with them. */

export const BUSINESS_CATEGORIES = [
  'barber',
  'hair',
  'nails',
  'brows_lashes',
  'cosmetics',
  'grooming',
  'fitness',
  'other',
] as const;
export const BusinessCategory = z.enum(BUSINESS_CATEGORIES);
export type BusinessCategory = z.infer<typeof BusinessCategory>;

/** Durations and buffers are multiples of 5 minutes (booking reservation tick, ADR-0002). */
export const RESERVATION_TICK_MINUTES = 5;
const fiveMinuteMultiple = z
  .number()
  .int()
  .min(0)
  .max(12 * 60)
  .refine((v) => v % RESERVATION_TICK_MINUTES === 0, { message: 'must be a multiple of 5' });

export const PublicService = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  durationMinutes: fiveMinuteMultiple.refine((v) => v > 0),
  priceAgorot: z.number().int().min(0),
  /** True when price is "starting from". */
  priceIsFrom: z.boolean(),
  /** Optional photo, one of the business's own uploaded images. */
  image: z.object({ id: z.string(), alt: z.string() }).nullable().default(null),
});
export type PublicService = z.infer<typeof PublicService>;

export const WeeklyHoursEntry = z.object({
  weekday: z.number().int().min(0).max(6),
  /** Minutes from local midnight. */
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
});
export type WeeklyHoursEntry = z.infer<typeof WeeklyHoursEntry>;

export const PublicBusiness = z.object({
  slug: z.string(),
  name: z.string(),
  category: BusinessCategory,
  description: z.string().nullable(),
  timezone: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  phone: z.string().nullable(),
  instagram: z.string().nullable(),
  website: z.string().nullable(),
  isDemo: z.boolean(),
  whatsapp: z.string().nullable(),
  publicEmail: z.string().nullable(),
  cancellationPolicy: z.string().nullable(),
  cancelWindowMinutes: z.number().int(),
  logo: z.object({ id: z.string(), alt: z.string() }).nullable(),
  cover: z.object({ id: z.string(), alt: z.string() }).nullable(),
  gallery: z.array(
    z.object({
      id: z.string(),
      alt: z.string(),
      width: z.number().nullable(),
      height: z.number().nullable(),
    }),
  ),
  staff: z.array(z.object({ id: z.string(), name: z.string() })),
  services: z.array(PublicService),
  hours: z.array(WeeklyHoursEntry),
  /** Online booking accepted (owner can pause it; demo businesses never accept bookings). */
  bookingEnabled: z.boolean(),
  /** Draft page shown only to its own members. */
  isPreview: z.boolean().default(false),
});
export type PublicBusiness = z.infer<typeof PublicBusiness>;

export const HealthResponse = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.object({ database: z.enum(['ok', 'error']) }),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
