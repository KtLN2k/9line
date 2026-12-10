import {
  formatIsraeliPhone,
  formatPrice,
  getZonedParts,
  minutesToHhmm,
  type PublicBusiness,
  type WeeklyHoursEntry,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { AtSign, Clock, Globe, Info, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AdSlot } from '../components/AdSlot';
import { BookingFlow } from '../components/booking/BookingFlow';
import {
  Button,
  buttonClass,
  Container,
  Dialog,
  ErrorState,
  Logo,
  Ltr,
  Skeleton,
  SkipLink,
} from '../components/ui';
import { fetchPublicBusiness, type LoadResult, mediaUrl } from '../lib/api';
import { useTitle } from '../lib/useTitle';

const t = he.business;

export function BusinessPage() {
  const { slug = '' } = useParams();
  const [result, setResult] = useState<LoadResult<PublicBusiness> | { state: 'loading' }>({
    state: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-triggers the fetch on retry
  useEffect(() => {
    const ctrl = new AbortController();
    setResult({ state: 'loading' });
    fetchPublicBusiness(slug, ctrl.signal).then(setResult, () => {});
    return () => ctrl.abort();
  }, [slug, attempt]);

  useTitle(
    result.state === 'ok'
      ? `${result.data.name} · ${he.meta.bookOnline}`
      : result.state === 'not_found'
        ? `${t.notFoundTitle} · 9line`
        : '9line',
  );

  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <main id="main" className="pb-28 lg:pb-0">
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
        {result.state === 'ok' && <BusinessView business={result.data} />}
      </main>
      <footer className="border-t border-line bg-white">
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

function BusinessView({ business: b }: { business: PublicBusiness }) {
  const phoneHref = b.phone ? `tel:${b.phone.replace(/[^+\d]/g, '')}` : null;
  const canBook = b.bookingEnabled && b.services.length > 0;
  const [booking, setBooking] = useState<{ serviceId: string | null; key: number } | null>(null);
  const [bookingDone, setBookingDone] = useState(false);
  const openBooking = (serviceId: string | null = null) => {
    setBookingDone(false);
    setBooking({ serviceId, key: Date.now() });
  };
  return (
    <>
      <div className="fade-in">
        {b.isPreview && (
          <div role="note" className="bg-accent text-ink">
            <Container className="flex items-center gap-2 py-2.5 text-[14px] font-bold">
              <Info className="size-4 shrink-0" aria-hidden />
              {t.draftBanner}
            </Container>
          </div>
        )}
        {b.isDemo && (
          <div role="note" className="bg-ink text-white">
            <Container className="flex items-center gap-2 py-2.5 text-[14px] font-medium">
              <Info className="size-4 shrink-0 text-accent" aria-hidden />
              {t.demoBanner}
            </Container>
          </div>
        )}

        {/* Cover photo, or an original monochrome panel when the business has not uploaded one. */}
        {b.cover ? (
          <div className="relative h-44 overflow-hidden bg-surface-dark sm:h-60 lg:h-72">
            <img
              src={mediaUrl(b.cover.id)}
              alt={b.cover.alt}
              className="size-full object-cover"
              fetchPriority="high"
              decoding="async"
            />
          </div>
        ) : (
          <div aria-hidden className="grain relative h-40 overflow-hidden bg-surface-dark sm:h-56 lg:h-64">
            <span className="absolute -bottom-[30%] end-[4%] select-none text-[16rem] leading-none font-black text-white/[0.05] sm:text-[22rem]">
              {b.name.slice(0, 1)}
            </span>
          </div>
        )}

        <Container className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px] lg:items-start lg:gap-10">
          {/* Start side: identity and info */}
          <div className="flex min-w-0 flex-col gap-6">
            <header className="relative -mt-12 rounded-[var(--radius-media)] border border-line bg-white p-5 sm:-mt-16 sm:p-8">
              {b.logo ? (
                <img
                  src={mediaUrl(b.logo.id)}
                  alt={b.logo.alt}
                  width={96}
                  height={96}
                  className="-mt-12 mb-4 size-20 rounded-[18px] border-4 border-white bg-white object-cover sm:-mt-16 sm:size-24"
                />
              ) : (
                <div
                  aria-hidden
                  className="-mt-12 mb-4 flex size-20 items-center justify-center rounded-[18px] border-4 border-white bg-ink text-[2.25rem] font-black text-accent sm:-mt-16 sm:size-24"
                >
                  {b.name.slice(0, 1)}
                </div>
              )}
              <p className="text-[15px] font-medium text-muted">
                {he.categories[b.category]}
                {b.city && ` · ${b.city}`}
              </p>
              <h1 className="mt-1 text-[2rem] leading-tight font-black tracking-tight break-words sm:text-[3rem]">
                {b.name}
              </h1>
              {b.description && <p className="mt-3 max-w-prose text-[17px] text-ink/80">{b.description}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                {canBook && (
                  <Button className="lg:hidden" onClick={() => openBooking()}>
                    {t.bookCta}
                  </Button>
                )}
                {phoneHref && (
                  <a href={phoneHref} className={buttonClass('secondary', 'md')}>
                    <Phone className="size-4" aria-hidden />
                    {t.call}
                  </a>
                )}
              </div>
            </header>

            <section
              aria-labelledby="services-title"
              className="rounded-[var(--radius-media)] border border-line bg-white p-5 sm:p-8 lg:hidden"
            >
              <ServicesList
                business={b}
                titleId="services-title"
                onBook={canBook ? openBooking : undefined}
              />
            </section>

            {b.gallery.length > 0 && (
              <section
                aria-labelledby="gallery-title"
                className="rounded-[var(--radius-media)] border border-line bg-white p-5 sm:p-8"
              >
                <h2 id="gallery-title" className="text-xl font-extrabold">
                  {t.gallery}
                </h2>
                <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {b.gallery.map((g) => (
                    <li key={g.id} className="overflow-hidden rounded-xl bg-paper">
                      <img
                        src={mediaUrl(g.id)}
                        alt={g.alt}
                        loading="lazy"
                        decoding="async"
                        width={g.width ?? undefined}
                        height={g.height ?? undefined}
                        className="aspect-square size-full object-cover"
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {!b.isDemo && <AdSlot placement="business_after_services" category={b.category} />}

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <section
                aria-labelledby="hours-title"
                className="rounded-[var(--radius-media)] border border-line bg-white p-5 sm:p-8"
              >
                <h2 id="hours-title" className="flex items-center gap-2 text-xl font-extrabold">
                  <Clock className="size-5" aria-hidden />
                  {t.hours}
                </h2>
                <HoursTable hours={b.hours} timezone={b.timezone} />
              </section>
              <ContactCard business={b} />
            </div>
          </div>

          {/* End side: booking panel (desktop). Sticky only on large screens where it fits. */}
          <aside
            id="booking"
            aria-labelledby="booking-title"
            className="hidden rounded-[var(--radius-media)] border border-line bg-white p-6 lg:sticky lg:top-6 lg:-mt-16 lg:block"
          >
            <ServicesList business={b} titleId="booking-title" onBook={canBook ? openBooking : undefined} />
            {canBook ? (
              <Button size="lg" className="mt-4 w-full" onClick={() => openBooking()}>
                {t.bookCta}
              </Button>
            ) : (
              <BookingNotice preview={b.isPreview} />
            )}
          </aside>
          {!canBook && (
            <div id="booking-mobile" className="lg:hidden">
              <BookingNotice preview={b.isPreview} />
            </div>
          )}
        </Container>
        <div className="h-10 lg:h-16" />
      </div>

      {/* Outside .fade-in: an animated transform would become the containing block of position:fixed. */}
      {/* Mobile bottom CTA with safe-area. */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 pt-3 backdrop-blur-sm lg:hidden">
        {canBook ? (
          <Button size="lg" className="w-full" onClick={() => openBooking()}>
            {t.bookCta}
          </Button>
        ) : (
          <a href="#booking-mobile" className={buttonClass('primary', 'lg', 'w-full')}>
            {t.bookCta}
          </a>
        )}
      </div>

      <Dialog
        open={!!booking}
        onClose={() => setBooking(null)}
        title={bookingDone ? b.name : `${tb.title} · ${b.name}`}
        variant="sheet"
        size="md"
      >
        {booking && (
          <BookingFlow
            key={booking.key}
            business={b}
            initialServiceId={booking.serviceId}
            onStepChange={(s) => setBookingDone(s === 'success')}
          />
        )}
      </Dialog>
    </>
  );
}

const tb = he.booking;

function ServicesList({
  business: b,
  titleId,
  onBook,
}: {
  business: PublicBusiness;
  titleId: string;
  onBook?: (serviceId: string) => void;
}) {
  return (
    <>
      <h2 id={titleId} className="text-xl font-extrabold">
        {t.services}
      </h2>
      {b.services.length === 0 ? (
        <p className="mt-3 text-muted">{t.noServices}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {b.services.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <p className="font-bold break-words">{s.name}</p>
                <p className="text-[14px] text-muted">{he.business.minutes(s.durationMinutes)}</p>
                {s.description && <p className="mt-1 text-[14px] text-ink/80">{s.description}</p>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <p className="font-bold">
                  {s.priceIsFrom && <span className="text-[13px] font-medium text-muted">{t.priceFrom}</span>}
                  {formatPrice(s.priceAgorot)}
                </p>
                {onBook && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onBook(s.id)}
                    aria-label={`${t.bookService}: ${s.name}`}
                  >
                    {t.bookService}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function BookingNotice({ preview = false }: { preview?: boolean }) {
  return (
    <div className="mt-4 rounded-[var(--radius-card)] bg-paper p-4">
      <p className="font-bold">{preview ? 'קביעת תורים תיפתח אחרי פרסום העמוד.' : t.bookingSoon}</p>
      {!preview && <p className="mt-1 text-[14px] text-muted">{t.bookingSoonHint}</p>}
    </div>
  );
}

function HoursTable({ hours, timezone }: { hours: WeeklyHoursEntry[]; timezone: string }) {
  // "Today" is the business's day, not the visitor's.
  const today = getZonedParts(Date.now(), timezone).weekday;
  return (
    <table className="mt-4 w-full text-[15px]">
      <caption className="sr-only">{t.hours}</caption>
      <tbody>
        {he.weekdays.map((day, weekday) => {
          const ranges = hours.filter((h) => h.weekday === weekday);
          return (
            <tr
              key={day}
              className={weekday === today ? 'font-bold' : ''}
              aria-current={weekday === today ? 'date' : undefined}
            >
              <th scope="row" className="py-1.5 pe-4 text-start font-[inherit]">
                {day}
              </th>
              <td className="py-1.5 text-end">
                {ranges.length === 0 ? (
                  <span className="text-muted">{t.closed}</span>
                ) : (
                  ranges.map((r) => (
                    <span key={r.startMinute} className="block">
                      <Ltr>
                        {minutesToHhmm(r.startMinute)}–{minutesToHhmm(r.endMinute)}
                      </Ltr>
                    </span>
                  ))
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ContactCard({ business: b }: { business: PublicBusiness }) {
  const address = [b.address, b.city].filter(Boolean).join(', ');
  const website = b.website?.startsWith('https://') ? b.website : null;
  const hasAny = address || b.phone || b.whatsapp || b.publicEmail || b.instagram || website;
  if (!hasAny) return null;
  const row = 'flex min-h-11 items-center gap-3 py-1 text-[15px]';
  return (
    <section
      aria-labelledby="contact-title"
      className="rounded-[var(--radius-media)] border border-line bg-white p-5 sm:p-8"
    >
      <h2 id="contact-title" className="text-xl font-extrabold">
        {t.contact}
      </h2>
      <ul className="mt-3">
        {address && (
          <li className={row}>
            <MapPin className="size-5 shrink-0" aria-hidden />
            {/* Demo businesses never link out to maps. */}
            {b.isDemo ? (
              <span>{address}</span>
            ) : (
              <a
                className="underline underline-offset-4"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {address} <span className="sr-only">({t.navigate})</span>
              </a>
            )}
          </li>
        )}
        {b.phone && (
          <li className={row}>
            <Phone className="size-5 shrink-0" aria-hidden />
            <a className="underline underline-offset-4" href={`tel:${b.phone.replace(/[^+\d]/g, '')}`}>
              <Ltr>{formatIsraeliPhone(b.phone)}</Ltr>
            </a>
          </li>
        )}
        {b.whatsapp && !b.isDemo && (
          <li className={row}>
            <MessageCircle className="size-5 shrink-0" aria-hidden />
            <a
              className="underline underline-offset-4"
              href={`https://wa.me/${b.whatsapp.replace(/[^\d]/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              וואטסאפ
            </a>
          </li>
        )}
        {b.publicEmail && (
          <li className={row}>
            <Mail className="size-5 shrink-0" aria-hidden />
            <a className="underline underline-offset-4" href={`mailto:${b.publicEmail}`}>
              <Ltr>{b.publicEmail}</Ltr>
            </a>
          </li>
        )}
        {b.instagram && (
          <li className={row}>
            <AtSign className="size-5 shrink-0" aria-hidden />
            <a
              className="underline underline-offset-4"
              href={`https://www.instagram.com/${encodeURIComponent(b.instagram)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="sr-only">{t.instagram} </span>
              <Ltr>@{b.instagram}</Ltr>
            </a>
          </li>
        )}
        {website && (
          <li className={row}>
            <Globe className="size-5 shrink-0" aria-hidden />
            <a
              className="underline underline-offset-4"
              href={website}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Ltr>{website.replace(/^https:\/\//, '')}</Ltr>
            </a>
          </li>
        )}
      </ul>
    </section>
  );
}

function BusinessSkeleton() {
  return (
    <Container className="grid gap-6 py-8 lg:grid-cols-[1fr_380px]" aria-busy="true">
      <span className="sr-only" role="status">
        {he.a11y.loading}
      </span>
      <div className="space-y-4">
        <Skeleton className="aspect-[16/7] w-full rounded-[var(--radius-media)]" />
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-20 w-full" />
      </div>
      <Skeleton className="hidden h-96 lg:block" />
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
