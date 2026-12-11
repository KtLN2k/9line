import { he } from '@9line/shared/i18n';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { adsPageAllowed, fillAdsenseSlot, loadAdsense } from '../lib/adsense';
import { api } from '../lib/api';

interface Ad {
  id: string;
  headline: string;
  body: string | null;
  url: string;
  advertiser: string;
}

interface AdsenseUnit {
  client: string;
  slot: string;
}

/**
 * Ad slot. Renders nothing unless the `ads_house` flag AND the placement are enabled server-side
 * and an approved creative exists. Only the placement key and the business category are sent — never
 * anything about the visitor or their booking. Clearly labelled, never a popup, generous hit-area spacing.
 */
export function AdSlot({
  placement,
  category = '',
  className = '',
}: {
  placement: 'business_after_services' | 'booking_confirmation' | 'landing_page' | 'search_results';
  category?: string;
  className?: string;
}) {
  const [ad, setAd] = useState<Ad | null>(null);
  const [adsense, setAdsense] = useState<AdsenseUnit | null>(null);
  useEffect(() => {
    // The home page asks for an ad only when the server served it with Google ads switched on, so
    // the home page makes no request at all while ads are off (it stays fully static).
    if (placement === 'landing_page' && !adsPageAllowed()) return;
    const ctrl = new AbortController();
    api<{ ad: Ad | null; adsense?: AdsenseUnit }>(
      `/public/ads?placement=${placement}&category=${encodeURIComponent(category)}`,
      { signal: ctrl.signal },
    ).then(
      (r) => {
        setAd(r.ad);
        // Google ads only in the business-page and home-page slots, and only where the page allows them.
        setAdsense(
          !r.ad &&
            r.adsense &&
            (placement === 'business_after_services' || placement === 'landing_page') &&
            adsPageAllowed()
            ? r.adsense
            : null,
        );
      },
      () => {
        setAd(null);
        setAdsense(null);
      },
    );
    return () => ctrl.abort();
  }, [placement, category]);
  if (adsense) return <GoogleAd unit={adsense} className={className} />;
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

/**
 * One AdSense unit, labelled like the house ads. Sits in the page's content column, never in the
 * booking panel or next to the booking bar, and is never a popup.
 */
function GoogleAd({ unit, className }: { unit: AdsenseUnit; className: string }) {
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !loadAdsense(unit.client)) return;
    filled.current = true;
    try {
      fillAdsenseSlot();
    } catch {
      // An ad that fails to load leaves an empty, labelled box; the page keeps working.
    }
  }, [unit.client]);
  return (
    <aside aria-label={he.ads.sponsored} className={`my-4 ${className}`}>
      <p className="mb-2 text-[12px] font-bold tracking-wide text-muted">{he.ads.sponsored}</p>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={unit.client}
        data-ad-slot={unit.slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
