import { z } from 'zod';
import { BUSINESS_CATEGORIES, type BusinessCategory } from './contracts';

/**
 * Areas of the country a business can be found under. A fixed list (not free text), so search
 * groups businesses the same way every time. City stays free text on the business page.
 */
export const AREAS = [
  { key: 'north', label: 'צפון' },
  { key: 'haifa', label: 'חיפה והקריות' },
  { key: 'sharon', label: 'השרון' },
  { key: 'center', label: 'מרכז' },
  { key: 'tel_aviv', label: 'תל אביב וגוש דן' },
  { key: 'jerusalem', label: 'ירושלים והסביבה' },
  { key: 'shfela', label: 'השפלה' },
  { key: 'south', label: 'דרום' },
  { key: 'eilat', label: 'אילת והערבה' },
  { key: 'judea_samaria', label: 'יהודה ושומרון' },
] as const;
export type AreaKey = (typeof AREAS)[number]['key'];
export const AREA_KEYS = AREAS.map((a) => a.key) as [AreaKey, ...AreaKey[]];
export const AreaKey = z.enum(AREA_KEYS);
export const areaLabel = (key: string | null | undefined): string | null =>
  AREAS.find((a) => a.key === key)?.label ?? null;

/** Keys of categories and service types: lower-case latin, digits and underscores. */
export const TaxonomyKey = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/);

/** The fixed business category a (possibly admin-added) category key is stored under. */
export function baseCategory(key: string): BusinessCategory {
  return (BUSINESS_CATEGORIES as readonly string[]).includes(key) ? (key as BusinessCategory) : 'other';
}

export const SearchQuery = z.object({
  category: TaxonomyKey,
  area: AreaKey.optional(),
  serviceType: TaxonomyKey.optional(),
  page: z.coerce.number().int().min(1).max(50).default(1),
});
export type SearchQuery = z.infer<typeof SearchQuery>;

export interface SearchResult {
  slug: string;
  name: string;
  categoryLabel: string;
  city: string | null;
  area: string | null;
  description: string | null;
  logoUrl: string | null;
  /** Service types this business offers that match the search, for a short line under the name. */
  serviceTypes: string[];
}

export interface Taxonomy {
  categories: { key: string; label: string }[];
  serviceTypes: { key: string; categoryKey: string; label: string }[];
  areas: { key: string; label: string }[];
}

export const SuggestionInput = z.object({
  kind: z.enum(['category', 'service_type']),
  categoryKey: TaxonomyKey.nullish(),
  label: z.string().trim().min(2).max(60),
  note: z
    .string()
    .trim()
    .max(300)
    .nullish()
    .transform((v) => v || null),
  /** Honeypot: people leave it empty. */
  website: z.string().max(0).optional(),
});
export type SuggestionInput = z.infer<typeof SuggestionInput>;
