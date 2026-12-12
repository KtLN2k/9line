import { z } from 'zod';
import { BusinessCategory, RESERVATION_TICK_MINUTES } from './contracts';
import { normalizeIsraeliPhone } from './phone';
import { AreaKey, TaxonomyKey } from './search';

/** Request bodies. The Worker parses every body with these; the SPA reuses them for client-side checks. */

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const Password = z.string().min(10).max(200);

const PasswordConfirmation = z.string().min(1).max(200);
// Previously installed clients send neither field. Once a client sends either, validate both.
export const RegisterInput = z
  .object({
    name: trimmed(80).min(1),
    email: Email,
    password: Password,
    confirmPassword: PasswordConfirmation.optional(),
    acceptTerms: z.boolean().optional(),
  })
  .superRefine((input, ctx) => {
    if (input.confirmPassword === undefined && input.acceptTerms === undefined) return;
    if (input.confirmPassword !== input.password)
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'password_mismatch' });
    if (input.acceptTerms !== true)
      ctx.addIssue({ code: 'custom', path: ['acceptTerms'], message: 'terms_required' });
  });
export const RegisterFormInput = RegisterInput.safeExtend({
  confirmPassword: PasswordConfirmation,
  acceptTerms: z.boolean(),
});
export const LoginInput = z.object({ email: Email, password: z.string().min(1).max(200) });
export const ForgotInput = z.object({ email: Email });
export const ResetInput = z.object({ token: z.string().min(20).max(200), password: Password });
export const VerifyInput = z.object({ token: z.string().min(20).max(200) });

export const PhoneInput = z
  .string()
  .trim()
  .max(30)
  .transform((v, ctx) => {
    const e164 = normalizeIsraeliPhone(v);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'phone' });
      return z.NEVER;
    }
    return e164;
  });
const optionalPhone = z
  .string()
  .trim()
  .max(30)
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const e164 = normalizeIsraeliPhone(v);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'phone' });
      return z.NEVER;
    }
    return e164;
  });

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https:\/\/[^\s<>"']+$/.test(v), { message: 'url' });

/**
 * A social profile, typed as a handle ("@studio"), a bare name or a pasted profile link. Stored as
 * the handle only, so the page always builds the link itself (never an arbitrary URL).
 */
const socialHandle = (site: RegExp, handle: RegExp, message: string) =>
  z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((v) => {
      if (!v) return null;
      const bare = v
        .replace(site, '')
        .replace(/[?#].*$/, '')
        .replace(/\/+$/, '')
        .replace(/^@/, '');
      return bare || null;
    })
    .refine((v) => v === null || handle.test(v), { message });

export const BusinessDetailsInput = z.object({
  name: trimmed(80).min(2),
  category: BusinessCategory,
  /** A category the platform admin added (then `category` is 'other'). Omit for the fixed ones. */
  categoryKey: TaxonomyKey.nullish(),
  /** Area of the country, for search. Omit to keep the current one. */
  area: AreaKey.nullish(),
  /** Show the business in search results. Omit to keep the current setting. */
  searchListed: z.boolean().optional(),
  description: optionalText(600),
  address: optionalText(160),
  city: optionalText(60),
  phone: optionalPhone,
  whatsapp: optionalPhone,
  publicEmail: z
    .string()
    .trim()
    .max(254)
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || z.email().safeParse(v).success, { message: 'email' }),
  instagram: socialHandle(
    /^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i,
    /^[A-Za-z0-9._]{1,30}$/,
    'instagram',
  ),
  facebook: socialHandle(
    /^(?:https?:\/\/)?(?:www\.|m\.|he-il\.)?(?:facebook|fb)\.com\//i,
    /^[A-Za-z0-9.-]{2,80}$/,
    'facebook',
  ),
  tiktok: socialHandle(/^(?:https?:\/\/)?(?:www\.|m\.)?tiktok\.com\//i, /^[A-Za-z0-9._]{2,24}$/, 'tiktok'),
  website: httpsUrl,
});
export type BusinessDetailsInput = z.infer<typeof BusinessDetailsInput>;

const minutes5 = (min: number, max: number) =>
  z
    .number()
    .int()
    .min(min)
    .max(max)
    .refine((v) => v % RESERVATION_TICK_MINUTES === 0, { message: 'multiple_of_5' });

export const ServiceInput = z.object({
  name: trimmed(80).min(1),
  description: optionalText(300),
  durationMinutes: minutes5(5, 720),
  bufferAfterMinutes: minutes5(0, 120).default(0),
  priceAgorot: z.number().int().min(0).max(10_000_000),
  priceIsFrom: z.boolean().default(false),
  isActive: z.boolean().default(true),
  /** Customers may book it together with other combinable services in one visit. */
  combinable: z.boolean().default(false),
  /** A photo the business already uploaded (gallery or cover). Omit to keep, null to remove. */
  imageMediaId: z.string().max(64).nullable().optional(),
  /** One of the fixed service types, for search. Omit to keep, null to clear. */
  serviceTypeKey: TaxonomyKey.nullable().optional(),
});
export type ServiceInput = z.infer<typeof ServiceInput>;

export const ReorderInput = z.object({ ids: z.array(z.string().max(64)).min(1).max(200) });

const minuteOfDay = minutes5(0, 1440);
export const WeeklyHoursInput = z.object({
  hours: z
    .array(
      z.object({ weekday: z.number().int().min(0).max(6), startMinute: minuteOfDay, endMinute: minuteOfDay }),
    )
    .max(70)
    .refine((rows) => rows.every((r) => r.endMinute > r.startMinute), { message: 'range' })
    .refine(
      (rows) => {
        for (let d = 0; d < 7; d++) {
          const day = rows.filter((r) => r.weekday === d).sort((a, b) => a.startMinute - b.startMinute);
          for (let i = 1; i < day.length; i++) {
            if ((day[i]?.startMinute ?? 0) < (day[i - 1]?.endMinute ?? 0)) return false;
          }
        }
        return true;
      },
      { message: 'overlap' },
    ),
});

export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ExceptionInput = z.object({
  kind: z.enum(['closed', 'open']),
  /** Local dates, inclusive. With times → partial day (one date only). */
  fromDate: IsoDate,
  toDate: IsoDate,
  startMinute: minuteOfDay.nullish(),
  endMinute: minuteOfDay.nullish(),
  note: optionalText(120),
});

export const BlockInput = z.object({
  staffId: z.string().max(64).nullish(),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  reason: optionalText(120),
});

export const PolicyInput = z.object({
  slotIntervalMinutes: z.union([
    z.literal(5),
    z.literal(10),
    z.literal(15),
    z.literal(20),
    z.literal(30),
    z.literal(60),
  ]),
  minLeadMinutes: z.number().int().min(0).max(10_080),
  horizonDays: z.number().int().min(1).max(365),
  cancelWindowMinutes: z.number().int().min(0).max(10_080),
  cancellationPolicy: optionalText(400),
  /** Left out by callers that don't show the switch; the setting then stays as it is. */
  approvalRequired: z.boolean().optional(),
});

export const NotificationSettingsInput = z.object({
  emailNewBooking: z.boolean(),
  emailCanceled: z.boolean(),
  emailRescheduled: z.boolean(),
  reminderHours: z.union([z.literal(0), z.literal(2), z.literal(12), z.literal(24)]),
});

export const SlugInput = z.object({ slug: z.string().max(60) });

export const StaffInput = z.object({
  displayName: trimmed(60).min(1),
  isActive: z.boolean().default(true),
  /** A short role shown under the name ("ספר בכיר"). Left out = unchanged; null or "" = none. */
  title: trimmed(40).nullish(),
});

export const CustomerContactInput = z.object({
  name: trimmed(80).min(2),
  phone: PhoneInput,
  email: z
    .string()
    .trim()
    .max(254)
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || z.email().safeParse(v).success, { message: 'email' }),
  note: optionalText(300),
});

/** Most services one combined booking may hold (the main one included). */
export const MAX_COMBINED_SERVICES = 4;

export const PublicBookingInput = CustomerContactInput.extend({
  serviceId: z.string().max(64),
  /** Further combinable services booked in the same visit, in the order chosen. */
  addOnIds: z
    .array(z.string().max(64))
    .max(MAX_COMBINED_SERVICES - 1)
    .default([]),
  staffId: z.string().max(64).nullish(),
  startsAt: z.number().int(),
  idempotencyKey: z.string().min(8).max(64),
  consent: z.literal(true),
});
export type PublicBookingInput = z.infer<typeof PublicBookingInput>;

export const ManualBookingInput = z.object({
  serviceId: z.string().max(64),
  staffId: z.string().max(64).nullish(),
  startsAt: z.number().int(),
  customerId: z.string().max(64).nullish(),
  name: trimmed(80).min(2).nullish(),
  phone: optionalPhone,
  note: optionalText(300),
  /** Owner may book outside opening hours; conflicts are still refused. */
  allowOutsideHours: z.boolean().default(false),
});

export const RescheduleInput = z.object({
  startsAt: z.number().int(),
  staffId: z.string().max(64).nullish(),
});
export const StatusInput = z.object({ status: z.enum(['completed', 'no_show', 'canceled']) });
export const CustomerNotesInput = z.object({ notes: optionalText(2000) });
export const ReportInput = z.object({
  reason: z.enum(['spam', 'fake', 'inappropriate', 'other']),
  details: optionalText(500),
});

/** Turn zod issues into `{ field: code }` without echoing submitted values. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message && issue.code === 'custom' ? issue.message : issue.code;
  }
  return out;
}
