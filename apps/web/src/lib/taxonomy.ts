import type { Taxonomy } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { api } from './api';
import { useLoad } from './useLoad';

export interface PublicTaxonomy extends Taxonomy {
  /** Whether customer search is switched on. */
  enabled: boolean;
}

let cache: Promise<PublicTaxonomy> | null = null;

/** Categories, service types and areas, loaded once per page load. */
export function loadTaxonomy(signal?: AbortSignal): Promise<PublicTaxonomy> {
  if (!cache) {
    cache = api<PublicTaxonomy>('/public/taxonomy', { signal }).catch((err) => {
      cache = null;
      throw err;
    });
  }
  return cache;
}

export function useTaxonomy() {
  return useLoad((signal) => loadTaxonomy(signal), []);
}

/** The label of a category key, from the loaded list or the eight built-in names. */
export function categoryName(taxonomy: Taxonomy | null, key: string): string {
  return (
    taxonomy?.categories.find((c) => c.key === key)?.label ??
    he.categories[key as keyof typeof he.categories] ??
    he.categories.other
  );
}
