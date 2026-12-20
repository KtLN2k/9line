import { type PublicBusiness, SAMPLE_BUSINESS, SAMPLE_SLUG, sampleForSlug } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { BusinessView } from '../components/business/BusinessView';
import { Container, ErrorState, Logo, Skeleton, SkipLink } from '../components/ui';
import { fetchPublicBusiness, type LoadResult } from '../lib/api';
import { setHomeScreenTitle } from '../lib/manifest';
import { countPageEvent } from '../lib/pageStats';
import { useTitle } from '../lib/useTitle';

const t = he.business;

// A shareable, non-persistent example. The standard one-person sample remains unchanged.
const teamDemo: PublicBusiness = {
  ...SAMPLE_BUSINESS,
  staff: [
    { id: 'sample-staff', name: 'מילה', title: 'מניקור ולק ג׳ל' },
    { id: 'sample-noa', name: 'נועה', title: 'עיצוב ציפורניים' },
    { id: 'sample-shir', name: 'שיר', title: 'מניקור ומבנה אנטומי' },
    { id: 'sample-yael', name: 'יעל', title: 'מניקור ולק ג׳ל' },
    { id: 'sample-eden', name: 'עדן', title: 'טיפוח כפות הידיים' },
  ],
  services: [
    ...SAMPLE_BUSINESS.services,
    {
      id: 'sample-french',
      name: 'פרנץ׳ קלאסי',
      description: 'בסיס טבעי ופס לבן עדין בקצה הציפורן.',
      durationMinutes: 60,
      priceAgorot: 14500,
      priceIsFrom: false,
      combinable: false,
      image: SAMPLE_BUSINESS.gallery[0] ?? null,
    },
    {
      id: 'sample-color',
      name: 'החלפת לק רגיל',
      description: 'הסרת לק קיים ומריחת גוון חדש.',
      durationMinutes: 20,
      priceAgorot: 5500,
      priceIsFrom: false,
      combinable: false,
      image: SAMPLE_BUSINESS.gallery[1] ?? null,
    },
    {
      id: 'sample-spa',
      name: 'טיפול ספא לידיים',
      description: 'פילינג עדין, מסכת לחות ועיסוי קצר.',
      durationMinutes: 30,
      priceAgorot: 9500,
      priceIsFrom: false,
      combinable: false,
      image: { id: 'sample-mask', src: '/demo/mila/product-5.webp', alt: '' },
    },
  ],
  products: [
    { name: 'מארז לקים', description: 'שלושה גוונים טבעיים', priceAgorot: 8900 },
    { name: 'שמן הזנה', description: 'לעור סביב הציפורן · 10 מ״ל', priceAgorot: 3900 },
    { name: 'קרם ידיים', description: 'בניחוח ורדים · 50 מ״ל', priceAgorot: 4900 },
    { name: 'לק מחזק', description: 'שכבת בסיס שקופה · 12 מ״ל', priceAgorot: 4500 },
    { name: 'ערכת שיוף', description: 'שתי פצירות ובאפר להברקה', priceAgorot: 2900 },
    { name: 'מסכת לחות לידיים', description: 'לטיפוח לילי · 100 מ״ל', priceAgorot: 6900 },
  ].map((product, i) => ({ ...product, id: `sample-product-${i}`, photoVersion: null })),
};

export function BusinessPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const [result, setResult] = useState<LoadResult<PublicBusiness> | { state: 'loading' }>({
    state: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-triggers the fetch on retry
  useEffect(() => {
    // The sample page is bundled with the app: no request, nothing stored.
    const sample = sampleForSlug(slug);
    if (sample) {
      setResult({ state: 'ok', data: sample });
      return;
    }
    const ctrl = new AbortController();
    setResult({ state: 'loading' });
    fetchPublicBusiness(slug, ctrl.signal).then(setResult, () => {});
    return () => ctrl.abort();
  }, [slug, attempt]);

  const shown = result.state === 'ok' && !result.data.sandbox && result.data.slug === slug;
  useEffect(() => {
    if (shown) countPageEvent(slug, 'page_view');
  }, [shown, slug]);

  // The name iPhone suggests when this page is added to the home screen.
  const loadedName = result.state === 'ok' ? result.data.name : null;
  useEffect(() => {
    if (loadedName) setHomeScreenTitle(loadedName);
  }, [loadedName]);

  useTitle(
    result.state === 'ok'
      ? `${result.data.name} · ${he.meta.bookOnline}`
      : result.state === 'not_found'
        ? `${t.notFoundTitle} · 9line`
        : '9line',
  );

  if (result.state === 'ok') {
    const time = Number(params.get('startsAt'));
    const initialBooking =
      params.get('book') === '1'
        ? {
            serviceIds: (params.get('services') ?? '').split(',').slice(0, 3),
            startsAt: Number.isSafeInteger(time) && time > 0 ? time : null,
            staffId: params.get('staff'),
          }
        : undefined;
    return (
      <div className="min-h-dvh bg-white">
        <SkipLink />
        <BusinessView
          key={result.data.slug}
          business={slug === SAMPLE_SLUG && params.get('team') === '1' ? teamDemo : result.data}
          initialBooking={initialBooking}
        />
      </div>
    );
  }
  return (
    <div className="min-h-dvh bg-white">
      <SkipLink />
      <main id="main">
        {result.state === 'loading' && <BusinessSkeleton />}
        {result.state === 'not_found' && <NotFoundBlock />}
        {result.state === 'offline' && (
          <Container className="py-16">
            <ErrorState offline message={t.offline} onRetry={retry} />
          </Container>
        )}
        {result.state === 'error' && (
          <Container className="py-16">
            <ErrorState message={t.loadError} onRetry={retry} />
          </Container>
        )}
      </main>
      <footer className="border-t border-line bg-paper">
        <Container className="flex items-center justify-center gap-2 py-6 text-[13px] text-muted">
          {he.footer.poweredBy}
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
        </Container>
      </footer>
    </div>
  );
}

// ───────────── States ─────────────

function BusinessSkeleton() {
  return (
    <Container className="py-4" aria-busy="true">
      <span className="sr-only" role="status">
        {he.a11y.loading}
      </span>
      <div className="flex h-14 items-center justify-between">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-6 w-16" />
      </div>
      <div className="mt-2 grid h-[clamp(220px,24vw,360px)] gap-3 md:grid-cols-[2.3fr_1fr]">
        <Skeleton className="size-full rounded-[18px]" />
        <div className="hidden gap-3 md:grid md:grid-rows-2">
          <Skeleton className="size-full rounded-[18px]" />
          <Skeleton className="size-full rounded-[18px]" />
        </div>
      </div>
      <Skeleton className="mt-8 h-12 w-2/3 max-w-md" />
      <Skeleton className="mt-3 h-5 w-1/2 max-w-sm" />
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_420px]">
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-[18px]" />
          <Skeleton className="h-20 w-full rounded-[18px]" />
          <Skeleton className="h-20 w-full rounded-[18px]" />
        </div>
        <Skeleton className="hidden h-96 rounded-[20px] lg:block" />
      </div>
    </Container>
  );
}

function NotFoundBlock() {
  return (
    <Container className="py-24">
      <h1 className="text-4xl font-black tracking-tight sm:text-5xl">{t.notFoundTitle}</h1>
      <p className="mt-3 max-w-prose text-[17px] text-ink/80">{t.notFoundBody}</p>
      <Link to="/" className="mt-6 inline-block font-bold underline underline-offset-4">
        {he.auth.backHome}
      </Link>
    </Container>
  );
}
