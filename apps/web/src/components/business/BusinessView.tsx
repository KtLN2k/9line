import {
  addOnCandidates,
  formatIsraeliPhone,
  formatPrice,
  type PublicBusiness,
  type PublicService,
  SAMPLE_SLUG,
  themeCssVars,
  whatsappGreeting,
  whatsappLink,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  Bookmark,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Globe,
  House,
  Info,
  ListChecks,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  Share2,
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
import { useHasUpcomingBooking } from '../../lib/myBookings';
import { isNativeApp } from '../../lib/native';
import { countPageEvent } from '../../lib/pageStats';
import { useSectionSpy } from '../../lib/useSectionSpy';
import { BottomNav, BottomNavSpacer } from '../../routes/app/BottomNav';
import { AdSlot } from '../AdSlot';
import { AddOnPicker } from '../booking/AddOnPicker';
import { BookingFlow } from '../booking/BookingFlow';
import { pickServices, staffForVisit } from '../booking/backend';
import { MyBookingsButton } from '../MyBookingsLookup';
import { Button, Dialog, Logo, Ltr, Slashed } from '../ui';
import { ArrowForward } from '../ui/DirIcons';
import { Catalog } from './Catalog';
import { Heading, HeadingOffset } from './heading';
import { groupHours, type OpenStatus, openStatus } from './hours';
import { InlineSchedule } from './InlineSchedule';
import { businessPhotos, PhotoMosaic } from './PhotoMosaic';
import { SavePageSheet, SavePrompt } from './SaveToPhone';
import { SocialGlyph, type SocialKind, socialHandles, socialHref, WhatsAppGlyph } from './social';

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
    // The chat opens with a short greeting already typed; the customer can edit it before sending.
    whatsappHref: b.whatsapp && live ? whatsappLink(b.whatsapp, whatsappGreeting(b.name)) : null,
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
  const showcase = !embedded && b.sandbox && b.slug === SAMPLE_SLUG;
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
  const [productsOpen, setProductsOpen] = useState(false);
  const showingProducts = productsOpen && !!b.products?.length;
  const showServices = () => {
    setProductsOpen(false);
    requestAnimationFrame(() => glideTo(ids.services, true));
  };
  const [bookingDone, setBookingDone] = useState(false);
  const [slotsStale, setSlotsStale] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  useFont(b.theme.font);
  const rootRef = useRef<HTMLDivElement>(null);
  useScrollReveal(rootRef, !embedded);

  // The fixed booking bar must never hide focused or scrolled-to content (WCAG 2.2 focus not obscured).
  const hasBar = canBook && !!service && !showingProducts;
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

  const openBooking = (pick: { startsAt: number | null; staffId: string | null } | null = null) => {
    setBookingDone(false);
    setSlotsStale(false);
    // Counted on the real page only, not in the editor preview or the landing demo.
    if (!embedded && b.slug && b.slug !== SAMPLE_SLUG) countPageEvent(b.slug, 'booking_started');
    // A third-party script cannot be unloaded from a document. Start the form in a fresh page.
    if (!embedded && adsPolicyOpen()) {
      const params = new URLSearchParams({ book: '1', services: serviceIds.join(',') });
      if (b.slug === SAMPLE_SLUG && b.staff.length > 1) params.set('team', '1');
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
  // The page's main booking action: the inline card where it shows (wide screens), else the sheet.
  const bookNow = canBook
    ? () => {
        if (showingProducts) {
          showServices();
          return;
        }
        const inline = document.getElementById(ids.booking);
        if (inline && inline.offsetParent !== null) inline.scrollIntoView({ block: 'start' });
        else openBooking();
      }
    : null;
  const [saveOpen, setSaveOpen] = useState(false);
  const section = useSectionSpy(showcase ? [ids.services, ids.info] : [ids.info, ids.services], !embedded);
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
  const photo = b.cover ?? b.gallery[0];
  const hero = (
    <>
      <BusinessCover photo={photo} />
      <BusinessProfile business={b} contact={contact} onBook={bookNow} infoId={ids.info} />
    </>
  );
  const details = (
    <div className="business-intro">
      <Wrap>
        <InfoStrip business={b} contact={contact} id={ids.info} />
        <AboutSection business={b} canBook={canBook} embedded={embedded} />
        <TeamSection
          business={b}
          serviceIds={serviceIds}
          onBook={canBook ? (staffId) => openBooking({ startsAt: null, staffId }) : null}
        />
      </Wrap>
    </div>
  );

  return (
    <Ctx.Provider value={ctx}>
      <HeadingOffset.Provider value={embedded ? headingOffset : 0}>
        <div
          ref={rootRef}
          className="public-brand @container relative bg-white font-sans text-ink"
          style={themeCssVars(b.theme) as CSSProperties}
          data-business-page=""
          data-mila-showcase={showcase ? '' : undefined}
        >
          {b.isPreview && (
            <div role="note" className="bg-accent text-on-accent">
              <Wrap className="flex items-center gap-2 py-2.5 text-[14px] font-bold">
                <Info className="size-4 shrink-0" aria-hidden />
                {t.draftBanner}
              </Wrap>
            </div>
          )}
          {b.isDemo && !embedded && (
            <div role="note" className={showcase ? 'mila-demo-note' : 'bg-ink text-white'}>
              <Wrap className="flex items-center gap-2 py-2.5 text-[14px] font-medium">
                <Info className={`size-4 shrink-0 ${showcase ? '' : 'text-accent'}`} aria-hidden />
                {b.sandbox
                  ? 'עמוד לדוגמה: אפשר לנסות את כל תהליך ההזמנה. שום תור לא נקבע ושום פרט לא נשמר.'
                  : t.demoBanner}
              </Wrap>
            </div>
          )}

          <div className="relative">
            <BusinessTopBar business={b} />
            <MainTag id={ids.main}>
              {photo ? <div className="business-hero">{hero}</div> : hero}
              {!showcase && details}
              <Wrap className={showcase ? 'mila-booking pb-12' : 'pb-12'}>
                <Catalog
                  id={ids.services}
                  products={b.products ?? []}
                  showingProducts={showingProducts}
                  select={setProductsOpen}
                >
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
                </Catalog>
              </Wrap>
              {showcase && details}
            </MainTag>
          </div>

          <BusinessFooter business={b} onBook={bookNow} showServices={showServices} />
          {/* Room under the footer for the fixed booking bar, so the page's last line can scroll clear of it. */}
          {hasBar && service && (
            <div
              aria-hidden
              className={`h-[calc(7.5rem+env(safe-area-inset-bottom))] bg-paper @5xl:hidden ${embedded ? '' : 'max-md:hidden'}`}
            />
          )}
          {/* Phones: room under the footer for the floating tab bar. */}
          {!embedded && <BottomNavSpacer className="bg-paper" />}

          {/* Outside .fade-in: an animated transform would become the containing block of position:fixed. */}
          {hasBar && service && (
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
                { label: 'שירותים', Icon: ListChecks, onClick: showServices },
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
                      onClick: showingProducts ? showServices : () => openBooking(),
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

/** The automatic fit samples a small image to distinguish photographic detail from a flat mark. */
function automaticImageFit(image: HTMLImageElement): 'round' | 'horizontal' {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 'round';
  try {
    ctx.drawImage(image, 0, 0, 24, 24);
    const { data } = ctx.getImageData(0, 0, 24, 24);
    const colors = new Set<number>();
    const tonalCounts = new Uint16Array(32);
    let transparent = 0;
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i + 3] ?? 0) < 224) {
        transparent++;
        continue;
      }
      const red = (data[i] ?? 0) >> 3;
      const green = (data[i + 1] ?? 0) >> 3;
      const blue = (data[i + 2] ?? 0) >> 3;
      colors.add(red * 1024 + green * 32 + blue);
      const tone = Math.round(0.21 * red + 0.72 * green + 0.07 * blue);
      tonalCounts[tone] = (tonalCounts[tone] ?? 0) + 1;
    }
    // Broad tonal detail also counts for monochrome photography.
    const hasPhotoDetail = colors.size >= 60 || tonalCounts.filter((count) => count >= 4).length >= 16;
    return transparent <= 48 && hasPhotoDetail ? 'round' : 'horizontal';
  } catch {
    return 'round';
  }
}

function useImageFit(image: PublicBusiness['logo'], style: PublicBusiness['theme']['logoStyle']) {
  const src = image ? imageSrc(image) : '';
  const [detected, setDetected] = useState<{ src: string; shape: 'round' | 'horizontal' }>();
  const shape = style === 'auto' ? (detected?.src === src ? detected.shape : 'round') : style;
  const onLoad =
    style === 'auto' && detected?.src !== src
      ? (event: { currentTarget: HTMLImageElement }) => {
          setDetected({ src, shape: automaticImageFit(event.currentTarget) });
        }
      : undefined;
  const crossOrigin = image && !image.src && isNativeApp() ? 'anonymous' : undefined;
  return { src, shape, onLoad, crossOrigin } as const;
}

/**
 * The business's own mark, in the owner's chosen style: a horizontal logo, a round logo next to
 * the name, or the name alone as a wordmark (also the fallback when no logo was uploaded).
 */
export function BusinessMark({ business: b, small = false }: { business: PublicBusiness; small?: boolean }) {
  const { src, shape, onLoad, crossOrigin } = useImageFit(b.logo, b.theme.logoStyle);
  if (!src || shape === 'text') return <Wordmark name={b.name} small={small} />;
  const round = shape === 'round';
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <img
        key={b.theme.logoStyle}
        crossOrigin={crossOrigin}
        src={src}
        alt={round ? '' : b.name}
        onLoad={onLoad}
        className={
          round
            ? `shrink-0 rounded-full bg-paper object-cover object-[50%_42%] ${small ? 'size-10' : 'size-11 @5xl:size-14'}`
            : `w-auto max-w-[180px] object-contain ${small ? 'h-9' : 'h-10 @5xl:h-12'}`
        }
      />
      {round && <Wordmark name={b.name} small={small} />}
    </span>
  );
}

/**
 * Over the cover photo: 9line's mark (back to the 9line site) and a share button, each on its own
 * frosted chip so they read on any photo.
 */
function BusinessTopBar({ business: b }: { business: PublicBusiness }) {
  return (
    <header className="biz-topbar">
      <Wrap className="flex h-16 items-center justify-between gap-3 @5xl:h-20">
        <div className="flex items-center gap-2">
          <ShareButton business={b} variant="chip" />
          <MyBookingsChip />
        </div>
        <Link to="/" aria-label={he.a11y.homeLink} className="biz-chip px-3">
          <Logo className="h-5 w-auto @5xl:h-6" />
        </Link>
      </Wrap>
    </header>
  );
}

/** A way back to the bookings kept on this device, once there is one still ahead. */
function MyBookingsChip() {
  const page = usePage();
  const ahead = useHasUpcomingBooking();
  if (page.embedded || page.sandbox) return null;
  if (!ahead) return null;
  return (
    <Link to="/my" className="biz-chip my-nav-chip" aria-label={he.myBookings.navLink}>
      <CalendarCheck className="size-[18px]" aria-hidden />
      <span>{he.myBookings.navLink}</span>
    </Link>
  );
}

/** Shares the page link: the phone's own share sheet where there is one, otherwise a copied link. */
function ShareButton({ business: b, variant }: { business: PublicBusiness; variant: 'chip' | 'action' }) {
  const page = usePage();
  const share = async () => {
    if (page.embedded || page.sandbox || !b.slug) {
      page.explain('בעמוד אמיתי הכפתור משתף את הקישור לעמוד העסק.');
      return;
    }
    const url = `${window.location.origin}/b/${encodeURIComponent(b.slug)}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: b.name, url });
      } catch {
        // Closed without sharing: nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      page.explain('הקישור לעמוד הועתק.');
    } catch {
      page.explain(url);
    }
  };
  if (variant === 'chip') {
    return (
      <button
        type="button"
        onClick={() => void share()}
        aria-label={`שיתוף העמוד של ${b.name}`}
        className="biz-chip size-11"
      >
        <Share2 className="size-5" aria-hidden />
      </button>
    );
  }
  return (
    <button type="button" onClick={() => void share()} className="biz-action">
      <span className="biz-action-icon">
        <Share2 aria-hidden />
      </span>
      <span className="biz-action-label">שיתוף</span>
    </button>
  );
}

/** The cover photo, or a soft wash of the page colour when the business has no photo yet. */
function BusinessCover({ photo }: { photo: PublicBusiness['cover'] | undefined }) {
  return (
    <div
      className="business-cover"
      data-photo={photo ? '' : undefined}
      style={photo ? { backgroundImage: `url(${JSON.stringify(imageSrc(photo))})` } : undefined}
    />
  );
}

/**
 * The business's face on its page, the way profile pages look in apps: a round logo (or a wide
 * logo on a tile, or the name's first letter) on the edge of a rounded sheet over the cover.
 */
export function ProfileAvatar({
  image,
  style,
  name,
}: {
  image: PublicBusiness['logo'];
  style: PublicBusiness['theme']['logoStyle'];
  name: string;
}) {
  const { src, shape, onLoad, crossOrigin } = useImageFit(image, style);
  if (!src || shape === 'text') {
    return (
      <span aria-hidden className="biz-avatar biz-avatar-initial">
        {Array.from(name.trim())[0] ?? ''}
      </span>
    );
  }
  return (
    <span className={`biz-avatar ${shape === 'horizontal' ? 'biz-avatar-wide' : ''}`}>
      <img
        key={style}
        crossOrigin={crossOrigin}
        src={src}
        alt=""
        onLoad={onLoad}
        className={`size-full ${shape === 'round' ? 'rounded-full object-cover object-[50%_42%]' : 'object-contain'}`}
      />
    </span>
  );
}

function QuickActions({ business: b, contact }: { business: PublicBusiness; contact: Contact }) {
  return (
    <ul className="biz-actions" aria-label="פעולות מהירות">
      {contact.whatsappHref && (
        <li>
          <ContactLink
            kind="whatsapp"
            href={contact.whatsappHref}
            label={`${t.whatsapp}: שליחת הודעה ל${b.name}`}
            className="biz-action"
          >
            <span className="biz-action-icon">
              <WhatsAppGlyph />
            </span>
            <span className="biz-action-label" aria-hidden>
              {t.whatsapp}
            </span>
          </ContactLink>
        </li>
      )}
      {contact.phoneHref && (
        <li>
          <ContactLink
            kind="phone"
            href={contact.phoneHref}
            label={`${t.call}: ${b.name}`}
            className="biz-action"
          >
            <span className="biz-action-icon">
              <Phone aria-hidden />
            </span>
            <span className="biz-action-label" aria-hidden>
              {t.call}
            </span>
          </ContactLink>
        </li>
      )}
      {contact.mapsHref && (
        <li>
          <ContactLink
            kind="maps"
            href={contact.mapsHref}
            label={`${t.navigate}: ${contact.address}`}
            className="biz-action"
          >
            <span className="biz-action-icon">
              <Navigation aria-hidden />
            </span>
            <span className="biz-action-label" aria-hidden>
              {t.navigate}
            </span>
          </ContactLink>
        </li>
      )}
      <li>
        <ShareButton business={b} variant="action" />
      </li>
    </ul>
  );
}

function BusinessProfile({
  business: b,
  contact,
  onBook,
  infoId,
}: {
  business: PublicBusiness;
  contact: Contact;
  onBook: (() => void) | null;
  infoId: string;
}) {
  const kind = b.categoryLabel ?? he.categories[b.category];
  return (
    <div className="business-profile">
      <Wrap className="flex flex-col items-center text-center">
        <ProfileAvatar image={b.logo} style={b.theme.logoStyle} name={b.name} />
        <Heading level={1} className="business-name">
          {b.name}
        </Heading>
        <div className="biz-meta contents">
          <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[15px] text-muted">
            {kind && <span className="font-semibold text-accent-ink">{kind}</span>}
            {kind && contact.place && <span aria-hidden>·</span>}
            {contact.place && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-4" aria-hidden />
                {contact.place}
              </span>
            )}
          </p>
          <OpenBadge business={b} />
        </div>
        <div className="biz-hero-ctas">
          {onBook && (
            <button type="button" className="biz-hero-book" onClick={onBook} data-demo="hero-book">
              <CalendarPlus className="size-5" aria-hidden />
              {t.heroBook}
            </button>
          )}
          <button type="button" className="biz-hero-info" onClick={() => glideTo(infoId, true)}>
            <Clock className="size-5" aria-hidden />
            {t.heroInfo}
          </button>
        </div>
        <QuickActions business={b} contact={contact} />
      </Wrap>
    </div>
  );
}

/** "פתוח עכשיו · עד 19:00" or "סגור עכשיו · נפתח מחר ב־09:00", from the weekly hours. */
function OpenBadge({ business: b }: { business: PublicBusiness }) {
  // Computed after mount: the server's clock and the visitor's must not disagree on first paint.
  const [status, setStatus] = useState<OpenStatus | null>(null);
  useEffect(() => {
    const tick = () => setStatus(openStatus(b.hours, b.timezone));
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [b.hours, b.timezone]);
  if (!status) return null;
  const when = (n: { inDays: number; weekday: number }) =>
    n.inDays === 0
      ? t.opensToday
      : n.inDays === 1
        ? t.opensTomorrow
        : t.opensOn(he.weekdays[n.weekday] ?? '');
  return (
    <p className="biz-open" data-open={status.open ? '' : undefined}>
      <span className="biz-open-dot" aria-hidden />
      <span className="font-extrabold">{status.open ? t.openNow : t.closedNow}</span>
      {status.open ? (
        <span>
          · <Ltr>{t.openUntil(status.until)}</Ltr>
        </span>
      ) : (
        status.next && <span>· {t.opensAt(when(status.next), status.next.at)}</span>
      )}
    </p>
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
    <span className="size-12 shrink-0 overflow-hidden rounded-xl bg-paper @min-[24rem]:size-14 @5xl:h-[72px] @5xl:w-24">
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
      <span className="min-w-0 text-[17px] font-extrabold [overflow-wrap:anywhere] @5xl:text-[20px]">
        {s.name}
      </span>
      <span className="text-[14px] text-muted @5xl:text-[15px]">{t.minutes(s.durationMinutes)}</span>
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
      <section
        id={b.products?.length ? undefined : ids.services}
        aria-labelledby={ids.servicesTitle}
        data-reveal=""
      >
        {heading}
        <p className="mt-3 text-muted">{t.noServices}</p>
      </section>
    );
  }
  const row =
    'flex items-center gap-3 rounded-[18px] border border-line bg-white p-3 pe-3.5 shadow-[0_1px_2px_rgb(21_25_54/4%)] @5xl:gap-5 @5xl:pe-5';
  if (!selectable) {
    return (
      <section
        id={b.products?.length ? undefined : ids.services}
        aria-labelledby={ids.servicesTitle}
        data-reveal=""
      >
        {heading}
        <ul className="mt-4 flex flex-col gap-2.5 @5xl:mt-6 @5xl:gap-3">
          {b.services.map((s) => (
            <li key={s.id} className={row}>
              {showThumbs && <ServiceThumb service={s} />}
              <ServiceBody service={s} />
              <span aria-hidden className="hidden h-8 w-px bg-line @min-[24rem]:block @5xl:h-8" />
              <Price service={s} className="text-[17px] font-black @5xl:text-[22px]" />
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section
      id={b.products?.length ? undefined : ids.services}
      aria-labelledby={ids.servicesTitle}
      data-reveal=""
    >
      {heading}
      <fieldset className="mt-4 flex flex-col gap-2.5 @5xl:mt-6 @5xl:gap-3">
        <legend className="sr-only">{tb.chooseService}</legend>
        {b.services.map((s) => (
          <label
            key={s.id}
            className={`group ${row} cursor-pointer transition-colors duration-[var(--duration-fast)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent hover:border-ink/30 has-checked:border-accent has-checked:bg-accent-soft has-checked:hover:border-accent`}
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
            <span aria-hidden className="hidden h-8 w-px bg-line @min-[24rem]:block @5xl:h-8" />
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
  canBook,
  embedded,
}: {
  business: PublicBusiness;
  canBook: boolean;
  embedded: boolean;
}) {
  const titleId = `${usePage().ids.main}-about`;
  const socials = socialHandles(b);
  const photos = businessPhotos(b);
  const perks: { icon: ReactNode; title: string; note: string }[] = [];
  const ic = 'size-5';
  if (canBook) perks.push({ icon: <CalendarCheck className={ic} aria-hidden />, ...t.perks.online });
  if (canBook) perks.push({ icon: <ShieldCheck className={ic} aria-hidden />, ...t.perks.noPrepay });
  if (b.services.length > 1)
    perks.push({ icon: <Sparkles className={ic} aria-hidden />, ...t.perks.services(b.services.length) });
  if (b.staff.length > 1)
    perks.push({ icon: <Users className={ic} aria-hidden />, ...t.perks.team(b.staff.length) });
  if (canBook && b.services.filter((x) => x.combinable).length > 1)
    perks.push({ icon: <Plus className={ic} aria-hidden />, ...t.perks.combine });
  const description = (b.description ?? '').trim();
  if (!description && photos.length === 0 && socials.length === 0 && perks.length === 0) return null;
  const kind = b.categoryLabel ?? he.categories[b.category];
  return (
    <section
      className="biz-about"
      aria-labelledby={titleId}
      data-reveal=""
      data-photos={photos.length || undefined}
    >
      <header className="biz-about-head">
        <div className="min-w-0">
          <span className="biz-about-mark" aria-hidden />
          <Heading level={2} id={titleId} className="biz-about-title">
            {t.about}
          </Heading>
          {kind && <p className="biz-about-kind">{kind}</p>}
        </div>
      </header>
      <div className="biz-about-layout">
        {photos.length > 0 && (
          <div className="biz-about-media">
            <PhotoMosaic business={b} embedded={embedded} />
          </div>
        )}
        <div className="biz-about-body">
          {description ? (
            <AboutText text={description} />
          ) : (
            <div className="biz-about-welcome">
              <p className="biz-about-welcome-title">{t.aboutWelcome}</p>
              <p className="biz-about-text">{canBook ? t.aboutWelcomeBook : t.aboutWelcomeInfo}</p>
            </div>
          )}
          {perks.length > 0 && (
            <div className="biz-steps-wrap">
              <p id={`${titleId}-perks`} className="biz-steps-title">
                {t.perksTitle}
              </p>
              <ul className="biz-steps" aria-labelledby={`${titleId}-perks`}>
                {perks.map((p, i) => (
                  <li
                    key={p.title}
                    className="biz-step"
                    // Where this item sits on the line, 0 at the top and 1 at the bottom, for the
                    // dark-to-light colour of its icon and of the stretch of line under it.
                    style={
                      {
                        '--t': perks.length > 1 ? i / (perks.length - 1) : 0,
                        '--t-next': perks.length > 1 ? (i + 1) / (perks.length - 1) : 0,
                      } as CSSProperties
                    }
                  >
                    <span className="biz-step-icon">{p.icon}</span>
                    <span className="min-w-0">
                      <span className="biz-step-title">{p.title}</span>
                      <span className="biz-step-note">{p.note}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {socials.length > 0 && <SocialLinks business={b} />}
        </div>
      </div>
    </section>
  );
}

/** The owner's own words. A long text opens at a few lines, with a button to read the rest. */
function AboutText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const textId = useId();
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again when the text changes
  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 2);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  return (
    <div className="biz-about-story">
      <p
        ref={ref}
        id={textId}
        className="biz-about-text whitespace-pre-line"
        data-clamped={!open ? '' : undefined}
        data-overflow={long && !open ? '' : undefined}
      >
        {text}
      </p>
      {(long || open) && (
        <button
          type="button"
          className="biz-about-more"
          aria-expanded={open}
          aria-controls={textId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t.readLess : t.readMore}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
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

function TeamSection({
  business: b,
  serviceIds,
  onBook,
}: {
  business: PublicBusiness;
  serviceIds: string[];
  onBook: ((staffId: string) => void) | null;
}) {
  if (b.staff.length < 2 && !b.staff[0]?.photo && !b.staff[0]?.title) return null;
  const available = staffForVisit(b, serviceIds);
  return (
    <section aria-label={t.team} className="biz-team" data-reveal="">
      <Heading level={2} className="text-2xl font-bold">
        {t.team}
      </Heading>
      <ul className="mt-4 flex gap-3 overflow-x-auto pb-2 no-scrollbar">
        {b.staff.map((m) => {
          const face = m.photo ? (
            <img src={m.photo} alt="" loading="lazy" decoding="async" className="biz-team-photo" />
          ) : (
            <span aria-hidden className="biz-team-photo biz-team-initial">
              {m.name.slice(0, 1)}
            </span>
          );
          const text = (
            <>
              <span className="mt-2 block truncate text-[15px] font-bold">{m.name}</span>
              {m.title && <span className="block truncate text-[13px] text-muted">{m.title}</span>}
            </>
          );
          return (
            <li key={m.id} className="biz-team-card">
              {onBook && available.includes(m) ? (
                <button type="button" className="biz-team-button" onClick={() => onBook(m.id)}>
                  {face}
                  <span className="sr-only">{t.teamBookPrefix} </span>
                  {text}
                  <span className="biz-team-book" aria-hidden>
                    <CalendarPlus className="size-3.5" />
                    {t.teamBookShort}
                  </span>
                </button>
              ) : (
                <>
                  {face}
                  {text}
                  {onBook && <span className="text-xs text-muted">לא בשירות שנבחר</span>}
                </>
              )}
            </li>
          );
        })}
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

function InfoRow({
  icon,
  title,
  aside,
  children,
}: {
  icon: ReactNode;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="biz-info-row">
      <span className="biz-info-icon">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <Heading level={2} className="text-[16px] font-extrabold">
            {title}
          </Heading>
          {aside}
        </div>
        <div className="mt-1.5 text-[15px]">{children}</div>
      </div>
    </div>
  );
}

function todayIndex(): number {
  // Hours are kept in Israel time; the page is for customers of a business in Israel.
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }).format(
    new Date(),
  );
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day);
}

function InfoStrip({ business: b, contact, id }: { business: PublicBusiness; contact: Contact; id: string }) {
  const groups = groupHours(b.hours);
  const today = todayIndex();
  const website = b.website?.startsWith('https://') ? b.website : null;
  const hasContact = b.phone || b.whatsapp || b.publicEmail || website;
  const link = 'font-semibold underline-offset-4 hover:underline';
  return (
    <section id={id} aria-label="פרטי העסק" data-reveal="" className="business-info">
      <InfoRow icon={<Clock aria-hidden />} title={t.hours}>
        <ul className="biz-hours">
          {groups.map((g) => {
            const isToday = today >= g.from && today <= g.to;
            return (
              <li key={g.days} data-today={isToday ? '' : undefined}>
                <span className="font-bold">
                  <span aria-hidden>{g.days}</span>
                  <span className="sr-only">{g.daysLong}</span>
                  {isToday && <span className="biz-today">היום</span>}
                </span>
                {g.ranges.length === 0 ? (
                  <span className="text-muted">{t.closed}</span>
                ) : (
                  <Ltr className="tabular-nums">{g.ranges.join(', ')}</Ltr>
                )}
              </li>
            );
          })}
        </ul>
      </InfoRow>
      {contact.address && (
        <InfoRow icon={<MapPin aria-hidden />} title="מיקום">
          <p>{contact.address}</p>
          {contact.mapsHref && (
            <ContactLink kind="maps" href={contact.mapsHref} className="biz-info-link">
              <Navigation className="size-4" aria-hidden />
              {t.navigate}
              <span className="sr-only">: {contact.address}</span>
            </ContactLink>
          )}
        </InfoRow>
      )}
      {hasContact && (
        <InfoRow icon={<MessageCircle aria-hidden />} title="יצירת קשר">
          <ul className="flex flex-col gap-1.5">
            {b.phone && (
              <li className="inline-flex items-center gap-2">
                <Phone className="size-4 text-muted" aria-hidden />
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
              <li className="inline-flex items-center gap-2">
                <WhatsAppGlyph className="size-4 text-muted" />
                <ContactLink kind="whatsapp" href={contact.whatsappHref} className={link}>
                  {t.whatsappMessage}
                </ContactLink>
              </li>
            )}
            {b.publicEmail && (
              <li className="inline-flex min-w-0 items-center gap-2">
                <Mail className="size-4 shrink-0 text-muted" aria-hidden />
                <a className={link} href={`mailto:${b.publicEmail}`}>
                  <Ltr>{b.publicEmail}</Ltr>
                </a>
              </li>
            )}
            {website && (
              <li className="inline-flex min-w-0 items-center gap-2">
                <Globe className="size-4 shrink-0 text-muted" aria-hidden />
                <a className={link} href={website} target="_blank" rel="noopener noreferrer">
                  <Ltr>{website.replace(/^https:\/\//, '')}</Ltr>
                </a>
              </li>
            )}
          </ul>
        </InfoRow>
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

function BusinessFooter({
  business: b,
  onBook,
  showServices,
}: {
  showServices: () => void;
  business: PublicBusiness;
  onBook: (() => void) | null;
}) {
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
              showServices();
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
          <MyBookingsButton className={nav} />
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
