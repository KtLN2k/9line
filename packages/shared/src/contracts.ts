import { z } from 'zod';
import { DEFAULT_THEME, PageTheme } from './theme';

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

/**
 * A media reference. `src` is set only for static assets bundled with the app (the sandbox demo
 * page); otherwise the image is served from /api/v1/media/:id.
 */
export const MediaRef = z.object({ id: z.string(), alt: z.string(), src: z.string().optional() });
export type MediaRef = z.infer<typeof MediaRef>;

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
  image: MediaRef.nullable().default(null),
  /** Can be booked together with other combinable services in one visit. */
  combinable: z.boolean().default(false),
});
export type PublicService = z.infer<typeof PublicService>;

export const WeeklyHoursEntry = z.object({
  weekday: z.number().int().min(0).max(6),
  /** Minutes from local midnight. */
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
});
export type WeeklyHoursEntry = z.infer<typeof WeeklyHoursEntry>;

export const PublicProduct = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  priceAgorot: z.number().int().min(0),
  photoVersion: z.number().nullable(),
});
export type PublicProduct = z.infer<typeof PublicProduct>;

export const PublicBusiness = z.object({
  slug: z.string(),
  name: z.string(),
  category: BusinessCategory,
  /** Label of a category the platform admin added later (stored as 'other'); null for the fixed ones. */
  categoryLabel: z.string().nullable().default(null),
  description: z.string().nullable(),
  timezone: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  phone: z.string().nullable(),
  instagram: z.string().nullable(),
  facebook: z.string().nullable().default(null),
  tiktok: z.string().nullable().default(null),
  website: z.string().nullable(),
  isDemo: z.boolean(),
  whatsapp: z.string().nullable(),
  publicEmail: z.string().nullable(),
  cancellationPolicy: z.string().nullable(),
  cancelWindowMinutes: z.number().int(),
  /** Online bookings are requests the owner approves first. */
  approvalRequired: z.boolean().optional(),
  logo: MediaRef.nullable(),
  cover: MediaRef.nullable(),
  gallery: z.array(
    MediaRef.extend({
      width: z.number().nullable(),
      height: z.number().nullable(),
    }),
  ),
  staff: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      photo: z.string().nullish(),
      title: z.string().nullish(),
      serviceIds: z.array(z.string()).optional(),
    }),
  ),
  products: z.array(PublicProduct).optional(),
  services: z.array(PublicService),
  hours: z.array(WeeklyHoursEntry),
  /** Online booking accepted (owner can pause it; demo businesses never accept bookings). */
  bookingEnabled: z.boolean(),
  /** Draft page shown only to its own members. */
  isPreview: z.boolean().default(false),
  /**
   * Sandbox page (the 9line sample page and the landing-page phone demo): the whole booking flow
   * runs in the browser, nothing is sent, stored or reserved.
   */
  sandbox: z.boolean().default(false),
  /** Page look chosen by the owner: accent colour, font and logo style. */
  theme: PageTheme.default(DEFAULT_THEME),
});
export type PublicBusiness = z.infer<typeof PublicBusiness>;

export const HealthResponse = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.object({ database: z.enum(['ok', 'error']) }),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
