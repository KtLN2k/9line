import { formatIsraeliPhone, formatPrice, type PublicBusiness, type PublicService } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  ArrowRight,
  AtSign,
  Check,
  Clock,
  Globe,
  Info,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AdSlot } from '../components/AdSlot';
import { BookingFlow } from '../components/booking/BookingFlow';
import { groupHours } from '../components/business/hours';
import { InlineSchedule } from '../components/business/InlineSchedule';
import { PhotoMosaic } from '../components/business/PhotoMosaic';
import { Button, Container, Dialog, ErrorState, Logo, Ltr, Skeleton, SkipLink } from '../components/ui';
import { fetchPublicBusiness, type LoadResult, mediaUrl } from '../lib/api';
import { useTitle } from '../lib/useTitle';

const t = he.business;
const tb = he.booking;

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

  if (result.state === 'ok') {
    return (
      <div className="min-h-dvh bg-white">
        <SkipLink />
        <BusinessView business={result.data} />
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

// ───────────── Page ─────────────

interface Contact {
  place: string;
  address: string;
  mapsHref: string | null;
  phoneHref: string | null;
  whatsappHref: string | null;
}

function contactOf(b: PublicBusiness): Contact {
  const address = [b.address, b.city].filter(Boolean).join(', ');
  return {
    place: b.city || b.address || '',
    address,
    // Demo businesses never link out to maps, WhatsApp or a phone line.
    mapsHref:
      address && !b.isDemo
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
        : null,
    phoneHref: b.phone && !b.isDemo ? `tel:${b.phone.replace(/[^+\d]/g, '')}` : null,
    whatsappHref: b.whatsapp && !b.isDemo ? `https://wa.me/${b.whatsapp.replace(/[^\d]/g, '')}` : null,
  };
}

function BusinessView({ business: b }: { business: PublicBusiness }) {
  const canBook = b.bookingEnabled && b.services.length > 0;
  const contact = contactOf(b);
  const [serviceId, setServiceId] = useState<string | null>(b.services[0]?.id ?? null);
  const service = b.services.find((s) => s.id === serviceId) ?? null;
  const [booking, setBooking] = useState<{
    key: number;
    startsAt: number | null;
    staffId: string | null;
  } | null>(null);
  const [bookingDone, setBookingDone] = useState(false);
  const [slotsStale, setSlotsStale] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // The fixed booking bar must never hide focused or scrolled-to content (WCAG 2.2 focus not obscured).
  const hasBar = canBook && !!service;
  useEffect(() => {
    if (!hasBar) return;
    const root = document.documentElement;
    const mq = window.matchMedia('(min-width: 1024px)');
    const apply = () => {
      const bar = document.getElementById('booking-bar');
      root.style.scrollPaddingBottom = mq.matches || !bar ? '' : `${bar.offsetHeight + 16}px`;
    };
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      root.style.scrollPaddingBottom = '';
    };
  }, [hasBar]);

  const openBooking = (pick: { startsAt: number; staffId: string | null } | null = null) => {
    setBookingDone(false);
    setSlotsStale(false);
    setBooking({ key: Date.now(), startsAt: pick?.startsAt ?? null, staffId: pick?.staffId ?? null });
  };
  const closeBooking = () => {
    setBooking(null);
    // A booking was made, or the chosen time was taken meanwhile: the inline times are out of date.
    if (slotsStale) setRefreshKey((k) => k + 1);
  };

  return (
    <>
      <BusinessHeader business={b} contact={contact} />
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

      <main id="main" className={canBook ? 'pb-40 lg:pb-0' : ''}>
        <Container className="fade-in pt-2 lg:pt-4">
          <PhotoMosaic business={b} />
          <TitleBlock business={b} contact={contact} />

          <div className="mt-8 grid grid-cols-1 gap-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(380px,440px)] lg:items-start lg:gap-12">
            <div className="flex min-w-0 flex-col gap-8">
              <ServicesSection
                business={b}
                selectable={canBook}
                selected={serviceId}
                onSelect={setServiceId}
              />
              {!b.isDemo && <AdSlot placement="business_after_services" category={b.category} />}
              {!canBook && (
                <div className="lg:hidden">
                  <BookingNotice preview={b.isPreview} />
                </div>
              )}
            </div>
            <aside className="hidden lg:sticky lg:top-6 lg:block">
              {canBook && service ? (
                <InlineSchedule
                  business={b}
                  service={service}
                  refreshKey={refreshKey}
                  onContinue={(pick) => openBooking(pick)}
                />
              ) : (
                <BookingNotice preview={b.isPreview} />
              )}
            </aside>
          </div>

          <InfoStrip business={b} contact={contact} />
        </Container>
      </main>

      <BusinessFooter
        business={b}
        onBook={
          canBook
            ? () => {
                const inline = document.getElementById('booking');
                if (inline && inline.offsetParent !== null) inline.scrollIntoView({ block: 'start' });
                else openBooking();
              }
            : null
        }
      />

      {/* Outside .fade-in: an animated transform would become the containing block of position:fixed. */}
      {canBook && service && (
        <div
          id="booking-bar"
          className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white px-5 pt-3 sm:px-8 lg:hidden"
        >
          <p className="mb-2.5 flex items-baseline gap-2 text-[16px] font-extrabold" aria-live="polite">
            <span className="min-w-0 truncate">{service.name}</span>
            <span aria-hidden className="text-muted">
              ·
            </span>
            <Price service={service} />
          </p>
          <Button variant="dark" size="lg" className="w-full" onClick={() => openBooking()}>
            בחירת מועד
            <ArrowRight className="icon-dir size-5 text-accent" aria-hidden />
          </Button>
        </div>
      )}

      <Dialog
        open={!!booking}
        onClose={closeBooking}
        title={bookingDone ? b.name : `${tb.title} · ${b.name}`}
        variant="sheet"
        size="md"
      >
        {booking && (
          <BookingFlow
            key={booking.key}
            business={b}
            initialServiceId={serviceId}
            initialStartsAt={booking.startsAt}
            initialStaffId={booking.staffId}
            onStepChange={(s) => {
              setBookingDone(s === 'success');
              if (s === 'success' || s === 'time') setSlotsStale(true);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

// ───────────── Header, title, contact ─────────────

/** The business's own mark: its logo, or its name set as a wordmark. */
function BusinessMark({ business: b, small = false }: { business: PublicBusiness; small?: boolean }) {
  if (b.logo) {
    return (
      <img
        src={mediaUrl(b.logo.id)}
        alt={b.name}
        className={`w-auto max-w-[180px] object-contain ${small ? 'h-9' : 'h-10 lg:h-12'}`}
      />
    );
  }
  const latin = /^[\x20-\x7E]+$/.test(b.name);
  return (
    <span
      dir="auto"
      className={`block max-w-[60vw] truncate leading-none ${
        latin
          ? `font-medium tracking-[0.2em] uppercase ${small ? 'text-[24px]' : 'text-[24px] lg:text-[34px]'}`
          : `font-black tracking-tight ${small ? 'text-[20px]' : 'text-[20px] lg:text-[26px]'}`
      }`}
    >
      {b.name}
    </span>
  );
}

const iconLink =
  'press flex items-center justify-center rounded-xl text-ink transition-colors duration-[var(--duration-fast)] hover:bg-ink/5 focus-visible:bg-ink/5';

function HeaderDivider() {
  return <span aria-hidden className="h-5 w-px bg-line" />;
}

function BusinessHeader({ business: b, contact }: { business: PublicBusiness; contact: Contact }) {
  return (
    <header>
      <Container className="flex h-16 items-center justify-between gap-4 lg:h-20">
        <BusinessMark business={b} />
        <div className="flex items-center gap-3 lg:gap-4">
          <div className="hidden items-center gap-3 lg:flex">
            {contact.whatsappHref && (
              <>
                <a
                  href={contact.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`וואטסאפ ל${b.name}`}
                  className={`${iconLink} size-11`}
                >
                  <MessageCircle className="size-6" aria-hidden />
                </a>
                <HeaderDivider />
              </>
            )}
            {contact.phoneHref && (
              <>
                <a
                  href={contact.phoneHref}
                  aria-label={`${t.call}: ${b.name}`}
                  className={`${iconLink} size-11`}
                >
                  <Phone className="size-6" aria-hidden />
                </a>
                <HeaderDivider />
              </>
            )}
            {contact.place && (
              <>
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-paper px-3 text-[14px] font-bold">
                  <MapPin className="size-4" aria-hidden />
                  {contact.place}
                </span>
                <HeaderDivider />
              </>
            )}
          </div>
          <Link to="/" aria-label={he.a11y.homeLink} className="rounded-md">
            <Logo className="h-5 w-auto lg:h-7" />
          </Link>
        </div>
      </Container>
    </header>
  );
}

function ContactButtons({
  business: b,
  contact,
  className,
}: {
  business: PublicBusiness;
  contact: Contact;
  className: string;
}) {
  const btn = `${iconLink} h-11 w-12 border border-line bg-white hover:border-ink/40 hover:bg-white lg:h-14 lg:w-[4.5rem]`;
  if (!contact.mapsHref && !contact.phoneHref && !contact.whatsappHref) return null;
  return (
    <div className={`items-center gap-2.5 ${className}`}>
      {contact.whatsappHref && (
        <a
          href={contact.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`וואטסאפ ל${b.name}`}
          className={btn}
        >
          <MessageCircle className="size-5 lg:size-6" aria-hidden />
        </a>
      )}
      {contact.phoneHref && (
        <a href={contact.phoneHref} aria-label={`${t.call}: ${b.name}`} className={btn}>
          <Phone className="size-5 lg:size-6" aria-hidden />
        </a>
      )}
      {contact.mapsHref && (
        <a
          href={contact.mapsHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t.navigate}: ${contact.address}`}
          className={btn}
        >
          <MapPin className="size-5 lg:size-6" aria-hidden />
        </a>
      )}
    </div>
  );
}

function TitleBlock({ business: b, contact }: { business: PublicBusiness; contact: Contact }) {
  return (
    <div className="mt-6 flex flex-col gap-4 lg:mt-8 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
      <div className="min-w-0">
        <p className="text-[14px] font-bold text-muted">{he.categories[b.category]}</p>
        <h1 className="mt-1 text-[2rem] leading-[1.08] font-black tracking-tight break-words sm:text-[2.5rem] lg:text-[3rem]">
          {b.name}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px]">
          {contact.place && (
            <span className="inline-flex items-center gap-1.5 font-bold">
              <MapPin className="size-[18px] text-accent" aria-hidden />
              {contact.place}
            </span>
          )}
          {contact.place && b.description && (
            <span aria-hidden className="hidden h-4 w-px bg-line lg:block" />
          )}
          {b.description && <span className="hidden text-muted lg:inline">{b.description}</span>}
          {contact.place && (contact.phoneHref || contact.whatsappHref) && (
            <span aria-hidden className="mx-1 h-5 w-px bg-line lg:hidden" />
          )}
          <ContactButtons business={b} contact={{ ...contact, mapsHref: null }} className="flex lg:hidden" />
        </div>
        {b.description && (
          <p className="mt-4 max-w-prose text-[15px] text-muted lg:hidden">{b.description}</p>
        )}
      </div>
      <ContactButtons business={b} contact={contact} className="hidden shrink-0 lg:flex" />
      <hr className="border-line lg:hidden" />
    </div>
  );
}

// ───────────── Services ─────────────

function Price({ service: s, className = '' }: { service: PublicService; className?: string }) {
  return (
    <span className={`shrink-0 whitespace-nowrap ${className}`}>
      {s.priceIsFrom && <span className="text-[13px] font-medium text-muted">{t.priceFrom}</span>}
      {formatPrice(s.priceAgorot)}
    </span>
  );
}

function ServiceThumb({ service: s }: { service: PublicService }) {
  return (
    <span className="hidden h-[72px] w-24 shrink-0 overflow-hidden rounded-xl bg-paper lg:block">
      {s.image ? (
        <img
          src={mediaUrl(s.image.id)}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="flex size-full items-center justify-center text-[1.75rem] font-black text-ink/15"
        >
          {s.name.slice(0, 1)}
        </span>
      )}
    </span>
  );
}

function ServiceBody({ service: s }: { service: PublicService }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex items-baseline gap-3">
        <span className="min-w-0 text-[17px] font-extrabold break-words lg:text-[20px]">{s.name}</span>
        <span className="ms-auto shrink-0 text-[14px] text-muted lg:hidden">
          {t.minutes(s.durationMinutes)}
        </span>
      </span>
      <span className="hidden text-[15px] text-muted lg:block">{t.minutes(s.durationMinutes)}</span>
      {s.description && (
        <span className="line-clamp-2 text-[13px] text-muted lg:text-[14px]">{s.description}</span>
      )}
    </span>
  );
}

function ServicesSection({
  business: b,
  selectable,
  selected,
  onSelect,
}: {
  business: PublicBusiness;
  selectable: boolean;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const showThumbs = b.services.some((s) => s.image);
  const heading = (
    <h2
      id="services-title"
      className="flex items-center gap-2 text-[1.625rem] font-black tracking-tight lg:text-[2rem]"
    >
      {selectable ? (
        <>
          <span className="lg:hidden">השירותים שלנו</span>
          <span className="hidden lg:inline">בחירת שירות</span>
        </>
      ) : (
        t.services
      )}
      <span aria-hidden className="font-black text-accent">
        /
      </span>
    </h2>
  );
  if (b.services.length === 0) {
    return (
      <section id="services" aria-labelledby="services-title">
        {heading}
        <p className="mt-3 text-muted">{t.noServices}</p>
      </section>
    );
  }
  const row =
    'flex items-center gap-3 border-b border-line py-4 lg:gap-5 lg:rounded-[18px] lg:border lg:p-3 lg:pe-5';
  if (!selectable) {
    return (
      <section id="services" aria-labelledby="services-title">
        {heading}
        <ul className="mt-4 flex flex-col lg:mt-6 lg:gap-3">
          {b.services.map((s) => (
            <li key={s.id} className={row}>
              {showThumbs && <ServiceThumb service={s} />}
              <ServiceBody service={s} />
              <span aria-hidden className="h-5 w-px bg-line lg:h-8" />
              <Price service={s} className="text-[17px] font-black lg:text-[22px]" />
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section id="services" aria-labelledby="services-title">
      {heading}
      <fieldset className="mt-4 flex flex-col lg:mt-6 lg:gap-3">
        <legend className="sr-only">{tb.chooseService}</legend>
        {b.services.map((s) => (
          <label
            key={s.id}
            className={`group ${row} cursor-pointer transition-colors duration-[var(--duration-fast)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent lg:hover:border-ink/30 lg:has-checked:border-accent lg:has-checked:bg-accent-soft lg:has-checked:hover:border-accent`}
          >
            <input
              type="radio"
              name="service"
              value={s.id}
              checked={selected === s.id}
              onChange={() => onSelect(s.id)}
              className="sr-only"
            />
            {/* Mobile: a check marks the chosen service. */}
            <span
              aria-hidden
              className="flex size-7 shrink-0 scale-75 items-center justify-center rounded-full bg-accent opacity-0 transition-[opacity,transform] duration-[var(--duration-fast)] group-has-checked:scale-100 group-has-checked:opacity-100 lg:hidden"
            >
              <Check className="size-4 text-white" strokeWidth={3.5} />
            </span>
            {showThumbs && <ServiceThumb service={s} />}
            <ServiceBody service={s} />
            <span aria-hidden className="h-5 w-px bg-line lg:h-8" />
            <Price service={s} className="text-[17px] font-black lg:min-w-20 lg:text-[22px]" />
            {/* Desktop: a radio dot. */}
            <span
              aria-hidden
              className="hidden size-6 shrink-0 items-center justify-center rounded-full border-2 border-ink/25 transition-colors duration-[var(--duration-fast)] group-has-checked:border-accent lg:flex"
            >
              <span className="size-3 scale-0 rounded-full bg-accent transition-transform duration-[var(--duration-fast)] group-has-checked:scale-100" />
            </span>
            {/* Mobile: the add affordance; the whole row is the control. */}
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-line text-accent transition-colors group-has-checked:border-accent group-has-checked:bg-accent-soft lg:hidden"
            >
              <Plus className="size-5" strokeWidth={2.25} />
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

function BookingNotice({ preview = false }: { preview?: boolean }) {
  return (
    <div id="booking-mobile" className="rounded-[20px] bg-paper p-5">
      <p className="font-bold">{preview ? 'קביעת תורים תיפתח אחרי פרסום העמוד.' : t.bookingSoon}</p>
      {!preview && <p className="mt-1 text-[14px] text-muted">{t.bookingSoonHint}</p>}
    </div>
  );
}

// ───────────── Info strip & footer ─────────────

function InfoColumn({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:items-center md:px-6 md:text-center md:not-first:border-s md:not-first:border-line">
      <h2 className="flex items-center gap-2 text-[17px] font-extrabold">
        {icon}
        {title}
      </h2>
      <div className="text-[15px]">{children}</div>
    </div>
  );
}

function InfoStrip({ business: b, contact }: { business: PublicBusiness; contact: Contact }) {
  const groups = groupHours(b.hours);
  const website = b.website?.startsWith('https://') ? b.website : null;
  const hasContact = b.phone || b.whatsapp || b.publicEmail || b.instagram || website;
  const link = 'underline-offset-4 hover:underline';
  return (
    <section
      aria-label="פרטי העסק"
      className="mt-12 grid grid-cols-1 gap-7 border-t border-line pt-8 pb-10 md:auto-cols-fr md:grid-flow-col md:gap-0 lg:mt-14"
    >
      <InfoColumn icon={<Clock className="size-5 text-accent" aria-hidden />} title={t.hours}>
        <ul className="flex flex-col gap-1 md:flex-row md:flex-wrap md:justify-center md:gap-x-4">
          {groups.map((g) => (
            <li key={g.days} className="flex gap-2">
              <span className="font-bold">
                <span aria-hidden>{g.days}</span>
                <span className="sr-only">{g.daysLong}</span>
              </span>
              {g.ranges.length === 0 ? (
                <span className="text-muted">{t.closed}</span>
              ) : (
                <Ltr>{g.ranges.join(', ')}</Ltr>
              )}
            </li>
          ))}
        </ul>
      </InfoColumn>
      {contact.address && (
        <InfoColumn icon={<MapPin className="size-5 text-accent" aria-hidden />} title="מיקום">
          {contact.mapsHref ? (
            <a className={link} href={contact.mapsHref} target="_blank" rel="noopener noreferrer">
              {contact.address} <span className="sr-only">({t.navigate})</span>
            </a>
          ) : (
            <span>{contact.address}</span>
          )}
        </InfoColumn>
      )}
      {hasContact && (
        <InfoColumn icon={<MessageCircle className="size-5 text-accent" aria-hidden />} title="יצירת קשר">
          <ul className="flex flex-col gap-1 md:items-center">
            {b.phone && (
              <li>
                {contact.phoneHref ? (
                  <a className={link} href={contact.phoneHref}>
                    <Ltr>{formatIsraeliPhone(b.phone)}</Ltr>
                  </a>
                ) : (
                  <Ltr>{formatIsraeliPhone(b.phone)}</Ltr>
                )}
              </li>
            )}
            {contact.whatsappHref && (
              <li>
                <a className={link} href={contact.whatsappHref} target="_blank" rel="noopener noreferrer">
                  וואטסאפ
                </a>
              </li>
            )}
            {b.publicEmail && (
              <li className="inline-flex items-center gap-1.5">
                <Mail className="size-4 text-muted" aria-hidden />
                <a className={link} href={`mailto:${b.publicEmail}`}>
                  <Ltr>{b.publicEmail}</Ltr>
                </a>
              </li>
            )}
            {b.instagram && (
              <li className="inline-flex items-center gap-1.5">
                <AtSign className="size-4 text-muted" aria-hidden />
                <a
                  className={link}
                  href={`https://www.instagram.com/${encodeURIComponent(b.instagram)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="sr-only">{t.instagram} </span>
                  <Ltr>{b.instagram}</Ltr>
                </a>
              </li>
            )}
            {website && (
              <li className="inline-flex items-center gap-1.5">
                <Globe className="size-4 text-muted" aria-hidden />
                <a className={link} href={website} target="_blank" rel="noopener noreferrer">
                  <Ltr>{website.replace(/^https:\/\//, '')}</Ltr>
                </a>
              </li>
            )}
          </ul>
        </InfoColumn>
      )}
    </section>
  );
}

function BusinessFooter({ business: b, onBook }: { business: PublicBusiness; onBook: (() => void) | null }) {
  const nav = 'rounded-sm font-medium transition-colors hover:text-accent-hover';
  return (
    <footer className="bg-paper">
      <Container className="flex flex-col gap-6 py-8 md:flex-row md:items-center md:justify-between">
        <div>
          <BusinessMark business={b} small />
          <p className="mt-1.5 text-[13px] text-muted">{he.categories[b.category]}</p>
        </div>
        <nav aria-label="קישורים בעמוד" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
          <a href="#services" className={nav}>
            שירותים
          </a>
          {onBook && (
            <>
              <span aria-hidden className="h-4 w-px bg-ink/15" />
              <button type="button" onClick={onBook} className={nav}>
                {t.bookCta}
              </button>
            </>
          )}
          <span aria-hidden className="h-4 w-px bg-ink/15" />
          <Link to="/accessibility" className={nav}>
            נגישות
          </Link>
          <span aria-hidden className="h-4 w-px bg-ink/15" />
          <Link to="/privacy" className={nav}>
            פרטיות
          </Link>
        </nav>
        <div className="flex items-center gap-3 text-[13px] text-muted">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-6 w-auto" />
          </Link>
          <span aria-hidden className="h-4 w-px bg-ink/15" />
          <span>ניהול תורים בחינם</span>
          <span>© {new Date().getFullYear()}</span>
        </div>
      </Container>
    </footer>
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
