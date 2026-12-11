import {
  addOnCandidates,
  formatIsraeliPhone,
  formatPrice,
  type PublicBusiness,
  type PublicService,
  SAMPLE_SLUG,
  themeCssVars,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  Bookmark,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Globe,
  House,
  Info,
  ListChecks,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router';
import { adsPolicyOpen } from '../../lib/adsense';
import { imageSrc } from '../../lib/api';
import { useFont } from '../../lib/fonts';
import { countPageEvent } from '../../lib/pageStats';
import { useSectionSpy } from '../../lib/useSectionSpy';
import { BottomNav, BottomNavSpacer } from '../../routes/app/BottomNav';
import { AdSlot } from '../AdSlot';
import { AddOnPicker } from '../booking/AddOnPicker';
import { BookingFlow } from '../booking/BookingFlow';
import { pickServices } from '../booking/backend';
import { Button, Dialog, Logo, Ltr, Slashed } from '../ui';
import { ArrowForward } from '../ui/DirIcons';
import { Heading, HeadingOffset } from './heading';
import { groupHours } from './hours';
import { InlineSchedule } from './InlineSchedule';
import { PhotoMosaic } from './PhotoMosaic';
import { SavePageSheet, SavePrompt } from './SaveToPhone';
import { SocialGlyph, type SocialKind, socialHandles, socialHref } from './social';

const t = he.business;
const tb = he.booking;

/** Page padding, sized by the page's own width (the page may sit inside a phone frame or a preview). */
function Wrap({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`mx-auto w-full max-w-[1280px] px-5 @min-[40rem]:px-8 ${className}`}>{children}</div>
  );
}

interface PageCtx {
  embedded: boolean;
  sandbox: boolean;
  ids: {
    main: string;
    services: string;
    servicesTitle: string;
    booking: string;
    scheduleTitle: string;
    bar: string;
  };
  /** Sandbox pages explain what a contact button would do instead of leaving the page. */
  explain: (message: string) => void;
}
const Ctx = createContext<PageCtx | null>(null);
function usePage(): PageCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('BusinessView context missing');
  return c;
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
  // Demo businesses never link out to maps, WhatsApp or a phone line. Sandbox pages show the
  // buttons, which explain what they would do (see ContactLink).
  const live = !b.isDemo || b.sandbox;
  return {
    place: b.city || b.address || '',
    address,
    mapsHref:
      address && live
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
        : null,
    phoneHref: b.phone && live ? `tel:${b.phone.replace(/[^+\d]/g, '')}` : null,
    whatsappHref: b.whatsapp && live ? `https://wa.me/${b.whatsapp.replace(/[^\d]/g, '')}` : null,
  };
}

type LinkKind = 'whatsapp' | 'phone' | 'maps' | SocialKind;

const SANDBOX_NOTE: Record<LinkKind, string> = {
  whatsapp: 'בעמוד אמיתי הכפתור פותח שיחת וואטסאפ עם העסק.',
  phone: 'בעמוד אמיתי הכפתור מחייג לעסק.',
  maps: 'בעמוד אמיתי הכפתור פותח ניווט לכתובת העסק.',
  instagram: 'בעמוד אמיתי הכפתור פותח את העמוד של העסק באינסטגרם.',
  facebook: 'בעמוד אמיתי הכפתור פותח את העמוד של העסק בפייסבוק.',
  tiktok: 'בעמוד אמיתי הכפתור פותח את העמוד של העסק בטיקטוק.',
};

/** A contact link; on sandbox pages a button that explains where it would lead. */
function ContactLink({
  kind,
  href,
  className,
  label,
  children,
}: {
  kind: LinkKind;
  href: string;
  className: string;
  label?: string;
  children: ReactNode;
}) {
  const page = usePage();
  if (page.sandbox) {
    return (
      <button
        type="button"
        aria-label={label}
        className={className}
        onClick={() => page.explain(SANDBOX_NOTE[kind])}
      >
        {children}
      </button>
    );
  }
  const external = kind !== 'phone';
  return (
    <a
      href={href}
      aria-label={label}
      className={className}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

export interface BusinessViewProps {
  business: PublicBusiness;
  /**
   * Rendered inside another page (landing-page phone, editor preview). The host element must be a
   * containing block for fixed descendants (e.g. `transform: translateZ(0)`), so the booking bar
   * and sheet stay inside it. Ids are made unique and headings start one level lower.
   */
  embedded?: boolean;
  /** Heading level offset when embedded (default 2: the page title becomes an h3). */
  headingOffset?: number;
  /** The selection carried into the ad-free document when a customer starts booking. */
  initialBooking?: { serviceIds: string[]; startsAt: number | null; staffId: string | null };
}

export function BusinessView({
  business: b,
  embedded = false,
  headingOffset = 2,
  initialBooking,
}: BusinessViewProps) {
  const canBook = b.bookingEnabled && b.services.length > 0;
  const contact = contactOf(b);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ids = embedded
    ? {
        main: `${uid}-main`,
        services: `${uid}-services`,
        servicesTitle: `${uid}-services-title`,
        booking: `${uid}-booking`,
        scheduleTitle: `${uid}-schedule-title`,
        bar: `${uid}-booking-bar`,
        info: `${uid}-info`,
      }
    : {
        main: 'main',
        services: 'services',
        servicesTitle: 'services-title',
        booking: 'booking',
        scheduleTitle: 'schedule-title',
        bar: 'booking-bar',
        info: 'info',
      };
  const [note, setNote] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 3200);
    return () => clearTimeout(id);
  }, [note]);
  const ctx: PageCtx = {
    embedded,
    sandbox: b.sandbox,
    ids,
    explain: (text) => setNote({ text, key: Date.now() }),
  };

  const [serviceId, setServiceId] = useState<string | null>(
    initialBooking?.serviceIds[0] ?? b.services[0]?.id ?? null,
  );
  // Services can arrive after the first render (editor preview): fall back to the first one.
  const mainService = b.services.find((s) => s.id === serviceId) ?? b.services[0] ?? null;
  // Other combinable services added to the same visit (kept only while they still apply).
  const [addOnPick, setAddOnPick] = useState<string[]>(initialBooking?.serviceIds.slice(1) ?? []);
  const candidates = addOnCandidates(b.services, mainService?.id ?? null);
  const addOnIds = addOnPick.filter((id) => candidates.some((c) => c.id === id));
  const serviceIds = mainService ? [mainService.id, ...addOnIds] : [];
  const service = pickServices(b, serviceIds);
  const [booking, setBooking] = useState<{
    key: number;
    startsAt: number | null;
    staffId: string | null;
  } | null>(
    canBook && initialBooking && !adsPolicyOpen()
      ? { key: 0, startsAt: initialBooking.startsAt, staffId: initialBooking.staffId }
      : null,
  );
  const [bookingDone, setBookingDone] = useState(false);
  const [slotsStale, setSlotsStale] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  useFont(b.theme.font);
  const rootRef = useRef<HTMLDivElement>(null);
  useScrollReveal(rootRef, !embedded);

  // The fixed booking bar must never hide focused or scrolled-to content (WCAG 2.2 focus not obscured).
  const hasBar = canBook && !!service;
  useEffect(() => {
    if (!hasBar || embedded) return;
    const root = document.documentElement;
    // Phones use the tab bar instead, which reserves its own room (see .bottom-nav in index.css).
    const wide = window.matchMedia('(min-width: 1024px)');
    const mqs = [wide, window.matchMedia('(min-width: 768px)')];
    const apply = () => {
      const bar = document.getElementById('booking-bar');
      root.style.scrollPaddingBottom =
        wide.matches || !bar || bar.offsetHeight === 0 ? '' : `${bar.offsetHeight + 16}px`;
    };
    apply();
    for (const mq of mqs) mq.addEventListener('change', apply);
    return () => {
      for (const mq of mqs) mq.removeEventListener('change', apply);
      root.style.scrollPaddingBottom = '';
    };
  }, [hasBar, embedded]);

  const openBooking = (pick: { startsAt: number; staffId: string | null } | null = null) => {
    setBookingDone(false);
    setSlotsStale(false);
    // Counted on the real page only, not in the editor preview or the landing demo.
    if (!embedded && b.slug && b.slug !== SAMPLE_SLUG) countPageEvent(b.slug, 'booking_started');
    // A third-party script cannot be unloaded from a document. Start the form in a fresh page.
    if (!embedded && adsPolicyOpen()) {
      const params = new URLSearchParams({ book: '1', services: serviceIds.join(',') });
      if (pick?.startsAt) params.set('startsAt', String(pick.startsAt));
      if (pick?.staffId) params.set('staff', pick.staffId);
      window.location.assign(`/b/${encodeURIComponent(b.slug)}?${params}`);
      return;
    }
    setBooking({ key: Date.now(), startsAt: pick?.startsAt ?? null, staffId: pick?.staffId ?? null });
  };
  const closeBooking = () => {
    setBooking(null);
    // A booking was made, or the chosen time was taken meanwhile: the inline times are out of date.
    if (slotsStale) setRefreshKey((k) => k + 1);
  };
  const [saveOpen, setSaveOpen] = useState(false);
  const section = useSectionSpy([ids.info, ids.services], !embedded);
  const MainTag = embedded ? 'div' : 'main';
  const sheetTitle = bookingDone ? b.name : `${tb.title} · ${b.name}`;
  const flow = booking && (
    <BookingFlow
      key={booking.key}
      business={b}
      initialServiceId={service?.id ?? null}
      initialAddOnIds={addOnIds}
      initialStartsAt={booking.startsAt}
      initialStaffId={booking.staffId}
      onStepChange={(s) => {
        setBookingDone(s === 'success');
        if (s === 'success' || s === 'time') setSlotsStale(true);
      }}
    />
  );

  return (
    <Ctx.Provider value={ctx}>
      <HeadingOffset.Provider value={embedded ? headingOffset : 0}>
        <div
          ref={rootRef}
          className="public-brand @container relative bg-white font-sans text-ink"
          style={themeCssVars(b.theme) as CSSProperties}
          data-business-page=""
        >
          <BusinessHeader business={b} contact={contact} />
          {b.isPreview && (
            <div role="note" className="bg-accent text-on-accent">
              <Wrap className="flex items-center gap-2 py-2.5 text-[14px] font-bold">
                <Info className="size-4 shrink-0" aria-hidden />
                {t.draftBanner}
              </Wrap>
            </div>
          )}
          {b.isDemo && !embedded && (
            <div role="note" className="bg-ink text-white">
              <Wrap className="flex items-center gap-2 py-2.5 text-[14px] font-medium">
                <Info className="size-4 shrink-0 text-accent" aria-hidden />
                {b.sandbox
                  ? 'עמוד לדוגמה: אפשר לנסות את כל תהליך ההזמנה. שום תור לא נקבע ושום פרט לא נשמר.'
                  : t.demoBanner}
              </Wrap>
            </div>
          )}

          <MainTag id={ids.main}>
            <BusinessHero business={b} canBook={canBook} servicesId={ids.services} />
            <div className="business-intro">
              <Wrap>
                <InfoStrip business={b} contact={contact} id={ids.info} />
                <AboutSection business={b} contact={contact} canBook={canBook} embedded={embedded} />
                <TeamSection business={b} />
              </Wrap>
            </div>
            <Wrap className="pb-12">
              <div className="mt-8 grid grid-cols-1 gap-10 @5xl:mt-10 @5xl:grid-cols-[minmax(0,1fr)_minmax(380px,440px)] @5xl:items-start @5xl:gap-12">
                <div className="flex min-w-0 flex-col gap-8">
                  <ServicesSection
                    business={b}
                    selectable={canBook}
                    selected={mainService?.id ?? null}
                    onSelect={(id) => {
                      setServiceId(id);
                      setAddOnPick([]);
                    }}
                  />
                  {canBook && mainService && service && candidates.length > 0 && (
                    <AddOnPicker
                      main={mainService.name}
                      candidates={candidates}
                      value={addOnIds}
                      onChange={setAddOnPick}
                      total={service}
                      className="-mt-3"
                    />
                  )}
                  {!b.isDemo && !b.sandbox && !embedded && (
                    <AdSlot placement="business_after_services" category={b.category} />
                  )}
                  {!canBook && (
                    <div className="@5xl:hidden">
                      <BookingNotice preview={b.isPreview} />
                    </div>
                  )}
                </div>
                <aside className="hidden @5xl:sticky @5xl:top-6 @5xl:block">
                  {canBook && service ? (
                    <InlineSchedule
                      business={b}
                      service={service}
                      serviceIds={serviceIds}
                      refreshKey={refreshKey}
                      ids={{ section: ids.booking, title: ids.scheduleTitle }}
                      onContinue={(pick) => openBooking(pick)}
                    />
                  ) : (
                    <BookingNotice preview={b.isPreview} />
                  )}
                </aside>
              </div>
            </Wrap>
          </MainTag>

          <BusinessFooter
            business={b}
            onBook={
              canBook
                ? () => {
                    const inline = document.getElementById(ids.booking);
                    if (inline && inline.offsetParent !== null) inline.scrollIntoView({ block: 'start' });
                    else openBooking();
                  }
                : null
            }
          />
          {/* Room under the footer for the fixed booking bar, so the page's last line can scroll clear of it. */}
          {canBook && service && (
            <div
              aria-hidden
              className={`h-[calc(7.5rem+env(safe-area-inset-bottom))] bg-paper @5xl:hidden ${embedded ? '' : 'max-md:hidden'}`}
            />
          )}
          {/* Phones: room under the footer for the floating tab bar. */}
          {!embedded && <BottomNavSpacer className="bg-paper" />}

          {/* Outside .fade-in: an animated transform would become the containing block of position:fixed. */}
          {canBook && service && (
            <div
              id={ids.bar}
              data-booking-bar=""
              className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white px-5 pt-3 @min-[40rem]:px-8 @5xl:hidden ${embedded ? 'pb-5' : 'pb-safe max-md:hidden'}`}
            >
              <p className="mb-2.5 flex items-baseline gap-2 text-[16px] font-extrabold" aria-live="polite">
                <span className="min-w-0 truncate">{service.name}</span>
                <span aria-hidden className="text-muted">
                  ·
                </span>
                <Price service={service} />
              </p>
              <Button
                variant="dark"
                size="lg"
                className="w-full"
                onClick={() => openBooking()}
                data-demo="open-booking"
              >
                בחירת מועד
                <ArrowForward className="size-5 text-accent" aria-hidden />
              </Button>
            </div>
          )}

          {/* Phones: the floating tab bar, with booking as its raised centre button. */}
          {!embedded && (
            <BottomNav
              label="ניווט בעמוד העסק"
              active={saveOpen ? 3 : section === ids.services ? 2 : section === ids.info ? 1 : 0}
              items={[
                {
                  label: 'ראשי',
                  Icon: House,
                  onClick: () => {
                    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
                  },
                },
                { label: 'פרטים', Icon: Info, onClick: () => glideTo(ids.info, true) },
                { label: 'שירותים', Icon: ListChecks, onClick: () => glideTo(ids.services, true) },
                {
                  label: he.pwa.savePage.tab,
                  Icon: Bookmark,
                  popup: true,
                  expanded: saveOpen,
                  onClick: () => setSaveOpen(true),
                },
              ]}
              center={
                canBook && service
                  ? {
                      label: 'קביעת תור',
                      srLabel: `קביעת תור: ${service.name}`,
                      Icon: CalendarPlus,
                      caption: true,
                      popup: true,
                      onClick: () => openBooking(),
                      data: { 'data-demo': 'open-booking-phone' },
                    }
                  : undefined
              }
            />
          )}
          {!embedded && (
            <>
              <SavePageSheet open={saveOpen} onClose={() => setSaveOpen(false)} name={b.name} />
              {!b.isPreview && b.slug && (
                <SavePrompt
                  slug={b.slug}
                  name={b.name}
                  paused={!!booking || saveOpen}
                  onOpen={() => setSaveOpen(true)}
                />
              )}
            </>
          )}

          {embedded ? (
            <FrameSheet open={!!booking} onClose={closeBooking} title={sheetTitle}>
              {flow}
            </FrameSheet>
          ) : (
            <Dialog open={!!booking} onClose={closeBooking} title={sheetTitle} variant="sheet" size="md">
              {flow}
            </Dialog>
          )}

          {note && (
            <div
              key={note.key}
              role="status"
              className="toast-in fixed inset-x-4 bottom-[max(7rem,calc(var(--app-bottom-inset)+2.5rem))] z-40 mx-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center text-[14px] font-medium text-white shadow-lg @5xl:bottom-8"
            >
              {note.text}
            </div>
          )}
        </div>
      </HeadingOffset.Provider>
    </Ctx.Provider>
  );
}

/**
 * Booking sheet drawn inside the host frame (a native modal dialog would escape to the top layer
 * of the whole document). Focus moves in on open, Escape closes, and focus returns on close.
 */
function FrameSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end @3xl:items-center @3xl:justify-center">
      <button
        type="button"
        tabIndex={-1}
        aria-label="סגירה"
        onClick={onClose}
        className="frame-backdrop absolute inset-0 bg-black/45"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
        className="frame-sheet relative flex max-h-[90%] w-full flex-col rounded-t-2xl bg-white shadow-2xl outline-none @3xl:max-w-lg @3xl:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <p id={titleId} className="min-w-0 truncate text-[15px] font-bold">
            {title}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="press flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-ink/5"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div data-sheet-body="" className="overflow-y-auto overscroll-contain px-5 pt-4">
          {children}
        </div>
      </div>
    </div>
  );
}

// ───────────── Header, title, contact ─────────────

/** Name set as a wordmark: Latin names in spaced capitals, Hebrew names heavy and tight. */
function Wordmark({ name, small }: { name: string; small: boolean }) {
  const latin = /^[\x20-\x7E]+$/.test(name);
  return (
    <span
      dir="auto"
      className={`block max-w-[60cqw] truncate leading-none ${
        latin
          ? `font-medium tracking-[0.2em] uppercase ${small ? 'text-[24px]' : 'text-[24px] @5xl:text-[34px]'}`
          : `font-black tracking-tight ${small ? 'text-[20px]' : 'text-[20px] @5xl:text-[26px]'}`
      }`}
    >
      {name}
    </span>
  );
}

/**
 * The business's own mark, in the owner's chosen style: a horizontal logo, a round logo next to
 * the name, or the name alone as a wordmark (also the fallback when no logo was uploaded).
 */
export function BusinessMark({ business: b, small = false }: { business: PublicBusiness; small?: boolean }) {
  const style = b.theme.logoStyle;
  if (b.logo && style === 'round') {
    return (
      <span className="flex min-w-0 items-center gap-2.5">
        <img
          src={imageSrc(b.logo)}
          alt=""
          className={`shrink-0 rounded-full bg-paper object-cover ${small ? 'size-10' : 'size-11 @5xl:size-14'}`}
        />
        <Wordmark name={b.name} small />
      </span>
    );
  }
  if (b.logo && style !== 'text') {
    return (
      <img
        src={imageSrc(b.logo)}
        alt={b.name}
        className={`w-auto max-w-[180px] object-contain ${small ? 'h-9' : 'h-10 @5xl:h-12'}`}
      />
    );
  }
  return <Wordmark name={b.name} small={small} />;
}

const iconLink =
  'press flex items-center justify-center rounded-xl text-ink transition-colors duration-[var(--duration-fast)] hover:bg-ink/5 focus-visible:bg-ink/5';

function HeaderDivider() {
  return <span aria-hidden className="h-5 w-px bg-line" />;
}

function BusinessHeader({ business: b, contact }: { business: PublicBusiness; contact: Contact }) {
  return (
    <header>
      <Wrap className="flex h-16 items-center justify-between gap-4 @5xl:h-20">
        <BusinessMark business={b} />
        <div className="flex items-center gap-3 @5xl:gap-4">
          <div className="hidden items-center gap-3 @5xl:flex">
            {contact.whatsappHref && (
              <>
                <ContactLink
                  kind="whatsapp"
                  href={contact.whatsappHref}
                  label={`וואטסאפ ל${b.name}`}
                  className={`${iconLink} size-11`}
                >
                  <MessageCircle className="size-6" aria-hidden />
                </ContactLink>
                <HeaderDivider />
              </>
            )}
            {contact.phoneHref && (
              <>
                <ContactLink
                  kind="phone"
                  href={contact.phoneHref}
                  label={`${t.call}: ${b.name}`}
                  className={`${iconLink} size-11`}
                >
                  <Phone className="size-6" aria-hidden />
                </ContactLink>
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
            <Logo className="h-5 w-auto @5xl:h-7" />
          </Link>
        </div>
      </Wrap>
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
  const btn = `${iconLink} h-11 w-12 border border-line bg-white hover:border-ink/40 hover:bg-white @5xl:h-14 @5xl:w-[4.5rem]`;
  if (!contact.mapsHref && !contact.phoneHref && !contact.whatsappHref) return null;
  return (
    <div className={`items-center gap-2.5 ${className}`}>
      {contact.whatsappHref && (
        <ContactLink kind="whatsapp" href={contact.whatsappHref} label={`וואטסאפ ל${b.name}`} className={btn}>
          <MessageCircle className="size-5 @5xl:size-6" aria-hidden />
        </ContactLink>
      )}
      {contact.phoneHref && (
        <ContactLink kind="phone" href={contact.phoneHref} label={`${t.call}: ${b.name}`} className={btn}>
          <Phone className="size-5 @5xl:size-6" aria-hidden />
        </ContactLink>
      )}
      {contact.mapsHref && (
        <ContactLink
          kind="maps"
          href={contact.mapsHref}
          label={`${t.navigate}: ${contact.address}`}
          className={btn}
        >
          <MapPin className="size-5 @5xl:size-6" aria-hidden />
        </ContactLink>
      )}
    </div>
  );
}

function BusinessHero({
  business: b,
  canBook,
  servicesId,
}: {
  business: PublicBusiness;
  canBook: boolean;
  servicesId: string;
}) {
  const photo = b.cover ?? b.gallery[0];
  return (
    <div
      className="business-hero"
      style={
        photo
          ? {
              backgroundImage: `linear-gradient(0deg, rgb(17 20 43 / 88%), rgb(17 20 43 / 55%)), url(${JSON.stringify(imageSrc(photo))})`,
            }
          : undefined
      }
    >
      <p className="mb-2 text-sm font-semibold">
        {[b.categoryLabel ?? he.categories[b.category], b.city].filter(Boolean).join(' · ')}
      </p>
      <Heading level={1} className="business-hero-name">
        {b.name}
      </Heading>
      {canBook && (
        <button type="button" className="business-hero-action" onClick={() => glideTo(servicesId)}>
          לבחירת שירות ותור
        </button>
      )}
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
    <span className="hidden h-[72px] w-24 shrink-0 overflow-hidden rounded-xl bg-paper @5xl:block">
      {s.image ? (
        <img
          src={imageSrc(s.image)}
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
        <span className="min-w-0 text-[17px] font-extrabold break-words @5xl:text-[20px]">{s.name}</span>
        <span className="ms-auto shrink-0 text-[14px] text-muted @5xl:hidden">
          {t.minutes(s.durationMinutes)}
        </span>
      </span>
      <span className="hidden text-[15px] text-muted @5xl:block">{t.minutes(s.durationMinutes)}</span>
      {s.description && (
        <span className="line-clamp-2 text-[13px] text-muted @5xl:text-[14px]">{s.description}</span>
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
  const { ids, embedded } = usePage();
  const showThumbs = b.services.some((s) => s.image);
  const heading = (
    <Heading
      level={2}
      id={ids.servicesTitle}
      className="text-[1.625rem] leading-tight font-black tracking-tight @5xl:text-[2rem]"
    >
      {selectable ? (
        <>
          <span className="@5xl:hidden">
            <Slashed text="השירותים שלנו" />
          </span>
          <span className="hidden @5xl:inline">
            <Slashed text="בחירת שירות" />
          </span>
        </>
      ) : (
        <Slashed text={t.services} />
      )}
    </Heading>
  );
  if (b.services.length === 0) {
    return (
      <section id={ids.services} aria-labelledby={ids.servicesTitle} data-reveal="">
        {heading}
        <p className="mt-3 text-muted">{t.noServices}</p>
      </section>
    );
  }
  const row =
    // The section below opens with its own rule, so the last row drops its line on mobile.
    'flex items-center gap-3 border-b border-line py-4 last:border-b-0 @5xl:gap-5 @5xl:last:border-b @5xl:rounded-[18px] @5xl:border @5xl:p-3 @5xl:pe-5';
  if (!selectable) {
    return (
      <section id={ids.services} aria-labelledby={ids.servicesTitle} data-reveal="">
        {heading}
        <ul className="mt-4 flex flex-col @5xl:mt-6 @5xl:gap-3">
          {b.services.map((s) => (
            <li key={s.id} className={row}>
              {showThumbs && <ServiceThumb service={s} />}
              <ServiceBody service={s} />
              <span aria-hidden className="h-5 w-px bg-line @5xl:h-8" />
              <Price service={s} className="text-[17px] font-black @5xl:text-[22px]" />
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section id={ids.services} aria-labelledby={ids.servicesTitle} data-reveal="">
      {heading}
      <fieldset className="mt-4 flex flex-col @5xl:mt-6 @5xl:gap-3">
        <legend className="sr-only">{tb.chooseService}</legend>
        {b.services.map((s) => (
          <label
            key={s.id}
            className={`group ${row} cursor-pointer transition-colors duration-[var(--duration-fast)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent @5xl:hover:border-ink/30 @5xl:has-checked:border-accent @5xl:has-checked:bg-accent-soft @5xl:has-checked:hover:border-accent`}
          >
            <input
              type="radio"
              name={embedded ? `${ids.services}-pick` : 'service'}
              value={s.id}
              checked={selected === s.id}
              onChange={() => onSelect(s.id)}
              className="sr-only"
            />
            {/* Mobile: a check marks the chosen service. */}
            <span
              aria-hidden
              className="flex size-7 shrink-0 scale-75 items-center justify-center rounded-full bg-accent opacity-0 transition-[opacity,transform] duration-[var(--duration-fast)] group-has-checked:scale-100 group-has-checked:opacity-100 @5xl:hidden"
            >
              <Check className="size-4 text-white" strokeWidth={3.5} />
            </span>
            {showThumbs && <ServiceThumb service={s} />}
            <ServiceBody service={s} />
            <span aria-hidden className="h-5 w-px bg-line @5xl:h-8" />
            <Price service={s} className="text-[17px] font-black @5xl:min-w-20 @5xl:text-[22px]" />
            {/* Desktop: a radio dot. */}
            <span
              aria-hidden
              className="hidden size-6 shrink-0 items-center justify-center rounded-full border-2 border-ink/25 transition-colors duration-[var(--duration-fast)] group-has-checked:border-accent @5xl:flex"
            >
              <span className="size-3 scale-0 rounded-full bg-accent transition-transform duration-[var(--duration-fast)] group-has-checked:scale-100" />
            </span>
            {/* Mobile: the add affordance; the whole row is the control. */}
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-line text-accent-ink transition-colors group-has-checked:border-accent group-has-checked:bg-accent-soft @5xl:hidden"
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
    <div className="rounded-[20px] bg-paper p-5">
      <p className="font-bold">{preview ? 'קביעת תורים תיפתח אחרי פרסום העמוד.' : t.bookingSoon}</p>
      {!preview && <p className="mt-1 text-[14px] text-muted">{t.bookingSoonHint}</p>}
    </div>
  );
}

// ───────────── Info strip & footer ─────────────

// ───────────── About, social links and team ─────────────

function AboutSection({
  business: b,
  contact,
  canBook,
  embedded,
}: {
  business: PublicBusiness;
  contact: Contact;
  canBook: boolean;
  embedded: boolean;
}) {
  const socials = socialHandles(b);
  const facts: { icon: ReactNode; text: string }[] = [];
  const ic = 'size-4 text-accent-ink';
  if (canBook) facts.push({ icon: <CalendarCheck className={ic} aria-hidden />, text: t.facts.online });
  if (canBook) facts.push({ icon: <ShieldCheck className={ic} aria-hidden />, text: t.facts.noPrepay });
  if (b.services.length > 1)
    facts.push({ icon: <Sparkles className={ic} aria-hidden />, text: t.facts.services(b.services.length) });
  if (b.staff.length > 1)
    facts.push({ icon: <Users className={ic} aria-hidden />, text: t.facts.team(b.staff.length) });
  if (canBook && b.services.filter((x) => x.combinable).length > 1)
    facts.push({ icon: <Plus className={ic} aria-hidden />, text: t.facts.combine });
  if (!b.description && b.gallery.length === 0 && socials.length === 0) return null;
  return (
    <div className="business-story" data-reveal="">
      <div>
        <Heading level={2} className="text-2xl font-bold">
          {t.about}
        </Heading>
        <p className="mt-3 max-w-prose leading-relaxed whitespace-pre-line">{b.description || b.name}</p>
        {facts.length > 0 && (
          <ul className="biz-facts">
            {facts.map((f) => (
              <li key={f.text}>
                {f.icon}
                {f.text}
              </li>
            ))}
          </ul>
        )}
        <ContactButtons business={b} contact={contact} className="mt-5 flex" />
        {socials.length > 0 && <SocialLinks business={b} />}
      </div>
      {b.gallery.length > 0 && (
        <div className="min-w-0">
          <PhotoMosaic business={b} embedded={embedded} />
        </div>
      )}
    </div>
  );
}

/**
 * The business's networks as story bubbles: a ring in each network's colours around its glyph, the
 * network's name and the handle underneath. One short row, on a phone too.
 */
function SocialLinks({ business: b }: { business: PublicBusiness }) {
  const page = usePage();
  // The display-only demo businesses never link out; sandbox pages explain instead (ContactLink).
  const live = !b.isDemo || page.sandbox;
  const titleId = `${page.ids.main}-social`;
  return (
    <div className="biz-follow">
      <div className="biz-follow-text">
        <p id={titleId} className="text-[17px] font-extrabold">
          {t.followUs}
        </p>
        <p className="mt-0.5 text-[13.5px] text-muted">{t.followNote}</p>
      </div>
      <ul className="biz-stories" aria-labelledby={titleId}>
        {socialHandles(b).map(({ kind, handle }) => {
          const inner = (
            <>
              <span className="biz-story-ring" data-kind={kind} aria-hidden>
                <span className="biz-story-face">
                  <SocialGlyph kind={kind} className="size-[22px]" />
                </span>
              </span>
              <span className="biz-story-name">{t[kind]}</span>
              <Ltr className="biz-story-handle">@{handle}</Ltr>
            </>
          );
          return (
            <li key={kind} className="min-w-0">
              {live ? (
                <ContactLink kind={kind} href={socialHref(kind, handle)} className="biz-story">
                  {inner}
                </ContactLink>
              ) : (
                <span className="biz-story">{inner}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TeamSection({ business: b }: { business: PublicBusiness }) {
  if (b.staff.length < 2) return null;
  return (
    <section aria-label={t.team} className="biz-team" data-reveal="">
      <Heading level={2} className="text-2xl font-bold">
        {t.team}
      </Heading>
      <ul className="mt-4 flex gap-3 overflow-x-auto pb-1 no-scrollbar">
        {b.staff.map((m) => (
          <li key={m.id} className="biz-team-card">
            {m.photo ? (
              <img src={m.photo} alt="" loading="lazy" decoding="async" className="biz-team-photo" />
            ) : (
              <span aria-hidden className="biz-team-photo biz-team-initial">
                {m.name.slice(0, 1)}
              </span>
            )}
            <span className="mt-2 block truncate text-[15px] font-bold">{m.name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Sections below the fold rise in as they scroll into view. Anything already on screen when the
 * page opens is left alone (no flash), nothing moves with reduced motion, and pages shown inside
 * another page (phone demo, editor preview) are left static.
 */
function useScrollReveal(root: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!el || !enabled || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    for (const t of el.querySelectorAll<HTMLElement>('[data-reveal]')) {
      if (t.getBoundingClientRect().top < window.innerHeight) continue;
      t.classList.add('reveal-pending');
      io.observe(t);
    }
    return () => {
      io.disconnect();
      for (const t of el.querySelectorAll('.reveal-pending')) t.classList.remove('reveal-pending', 'is-in');
    };
  }, [root, enabled]);
}

function InfoColumn({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 @3xl:items-center @3xl:px-6 @3xl:text-center @3xl:not-first:border-s @3xl:not-first:border-line">
      <Heading level={2} className="flex items-center gap-2 text-[17px] font-extrabold">
        {icon}
        {title}
      </Heading>
      <div className="text-[15px]">{children}</div>
    </div>
  );
}

function InfoStrip({ business: b, contact, id }: { business: PublicBusiness; contact: Contact; id: string }) {
  const groups = groupHours(b.hours);
  const website = b.website?.startsWith('https://') ? b.website : null;
  const hasContact = b.phone || b.whatsapp || b.publicEmail || website;
  const link = 'underline-offset-4 hover:underline';
  return (
    <section
      id={id}
      aria-label="פרטי העסק"
      data-reveal=""
      className="business-info grid grid-cols-1 gap-5 @3xl:auto-cols-fr @3xl:grid-flow-col @3xl:gap-0"
    >
      <InfoColumn icon={<Clock className="size-5 text-accent-ink" aria-hidden />} title={t.hours}>
        <ul className="flex flex-col gap-1 @3xl:flex-row @3xl:flex-wrap @3xl:justify-center @3xl:gap-x-4">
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
        <InfoColumn icon={<MapPin className="size-5 text-accent-ink" aria-hidden />} title="מיקום">
          {contact.mapsHref ? (
            <ContactLink kind="maps" href={contact.mapsHref} className={link}>
              {contact.address} <span className="sr-only">({t.navigate})</span>
            </ContactLink>
          ) : (
            <span>{contact.address}</span>
          )}
        </InfoColumn>
      )}
      {hasContact && (
        <InfoColumn icon={<MessageCircle className="size-5 text-accent-ink" aria-hidden />} title="יצירת קשר">
          <ul className="flex flex-col gap-1 @3xl:items-center">
            {b.phone && (
              <li>
                {contact.phoneHref ? (
                  <ContactLink kind="phone" href={contact.phoneHref} className={link}>
                    <Ltr>{formatIsraeliPhone(b.phone)}</Ltr>
                  </ContactLink>
                ) : (
                  <Ltr>{formatIsraeliPhone(b.phone)}</Ltr>
                )}
              </li>
            )}
            {contact.whatsappHref && (
              <li>
                <ContactLink kind="whatsapp" href={contact.whatsappHref} className={link}>
                  וואטסאפ
                </ContactLink>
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

/**
 * Scrolls to a section on this page, gently unless the visitor asked for less motion. With
 * `moveFocus`, keyboard focus follows the jump the way a plain in-page link would.
 */
function glideTo(id: string, moveFocus = false) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  if (moveFocus) {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  }
}

function BusinessFooter({ business: b, onBook }: { business: PublicBusiness; onBook: (() => void) | null }) {
  const { ids } = usePage();
  const nav = 'rounded-sm font-medium transition-colors hover:text-accent-ink';
  return (
    <footer className="bg-paper">
      <Wrap className="flex flex-col gap-6 py-8 @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <div>
          <BusinessMark business={b} small />
          <p className="mt-1.5 text-[13px] text-muted">{b.categoryLabel ?? he.categories[b.category]}</p>
        </div>
        <nav aria-label="קישורים בעמוד" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
          <a
            href={`#${ids.services}`}
            className={nav}
            onClick={(e) => {
              e.preventDefault();
              glideTo(ids.services, true);
            }}
          >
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
          <Link to="/terms" className={nav}>
            {he.legal.termsTitle}
          </Link>
          <Link to="/contact" className={nav}>
            תמיכת 9line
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
      </Wrap>
    </footer>
  );
}
