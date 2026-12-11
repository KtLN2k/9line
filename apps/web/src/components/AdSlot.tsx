import { he } from '@9line/shared/i18n';
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Ad {
  id: string;
  headline: string;
  body: string | null;
  url: string;
  advertiser: string;
}

/**
 * House-ad slot. Renders nothing unless the `ads_house` flag AND the placement are enabled server-side
 * and an approved creative exists. Only the placement key and the business category are sent — never
 * anything about the visitor or their booking. Clearly labelled, never a popup, generous hit-area spacing.
 */
export function AdSlot({
  placement,
  category,
  className = '',
}: {
  placement: 'business_after_services' | 'booking_confirmation';
  category: string;
  className?: string;
}) {
  const [ad, setAd] = useState<Ad | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    api<{ ad: Ad | null }>(`/public/ads?placement=${placement}&category=${encodeURIComponent(category)}`, {
      signal: ctrl.signal,
    }).then(
      (r) => setAd(r.ad),
      () => setAd(null),
    );
    return () => ctrl.abort();
  }, [placement, category]);
  if (!ad || !/^https:\/\//.test(ad.url)) return null;
  return (
    <aside
      aria-label={he.ads.sponsored}
      className={`rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4 ${className}`}
    >
      <p className="mb-2 text-[12px] font-bold tracking-wide text-muted">
        {he.ads.sponsored} · {ad.advertiser}
      </p>
      <p className="font-bold">{ad.headline}</p>
      {ad.body && <p className="mt-1 text-[14px] text-ink/80">{ad.body}</p>}
      <a
        href={ad.url}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="mt-3 inline-flex min-h-11 items-center gap-1 text-[14px] font-bold underline underline-offset-4"
      >
        לפרטים
        <ExternalLink className="size-4" aria-hidden />
        <span className="sr-only">(נפתח בחלון חדש)</span>
      </a>
    </aside>
  );
}
