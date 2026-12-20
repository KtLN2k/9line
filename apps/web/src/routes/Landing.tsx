import { BARBER_SAMPLE, SAMPLE_BUSINESS } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { AppWindow, Infinity as InfinityIcon, Tag } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { Link } from 'react-router';
import { AdSlot } from '../components/AdSlot';
import { HeroVisual } from '../components/landing/HeroVisual';
import { HowItWorks } from '../components/landing/HowItWorks';
import { LiveDemo } from '../components/landing/LiveDemo';
import { AgendaPreview, CalendarPreview } from '../components/landing/Previews';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { Container, LinkButton, Reveal, SkipLink, Slashed, SwapLabel } from '../components/ui';
import { ArrowForward } from '../components/ui/DirIcons';
import { useTitle } from '../lib/useTitle';

const t = he.landing;
const valueIcons = [Tag, InfinityIcon, AppWindow];

const examples = [
  { business: SAMPLE_BUSINESS, label: 'MILA' },
  { business: BARBER_SAMPLE, label: 'עידן טל' },
] as const;

export function Landing() {
  const [slide, setSlide] = useState(0);
  const [manual, setManual] = useState(false);
  const advance = useCallback(() => setSlide((n) => n + 1), []);
  const active = examples[slide % examples.length] ?? examples[0];
  useTitle(he.meta.siteTitle);
  return (
    <div className="public-brand landing">
      <SkipLink />
      <SiteHeader />
      <main id="main">
        {/* 1 — Hero */}
        <section aria-labelledby="hero-title" className="landing-hero">
          <div className="landing-hero-grid">
            <div className="landing-hero-copy fade-in">
              <h1 id="hero-title" className="landing-hero-heading font-black tracking-[-0.045em]">
                <span className="block">{t.heroLine1}</span>
                <span className="block">{t.heroLine2}</span>
              </h1>
              <p className="mt-4 text-[1.15rem] leading-snug text-white/90 sm:text-[1.5rem]">
                {t.heroSubtitle}
              </p>
              <div className="mt-7 flex flex-col items-start gap-3">
                <LinkButton
                  to="/register"
                  size="xl"
                  className="swap-trigger w-full max-w-[26rem] text-[1.35rem]! sm:min-h-16! sm:text-[1.55rem]!"
                >
                  <SwapLabel label={he.nav.startFree} next={he.nav.startFreeHover} />
                </LinkButton>
                <div className="flex w-full max-w-[26rem] flex-wrap items-center justify-between gap-x-2">
                  <Link
                    to={`/b/${active.business.slug}`}
                    onFocus={() => setManual(true)}
                    onPointerEnter={() => setManual(true)}
                    aria-label={`${t.heroSecondary} · ${active.business.name}`}
                    className="group inline-flex min-h-11 items-center justify-center gap-1.5 px-2 text-[17px] font-bold"
                  >
                    <span className="underline decoration-2 underline-offset-[6px] group-hover:decoration-accent">
                      {t.heroSecondary}
                    </span>
                    <ArrowForward
                      className="size-5 transition-transform group-hover:-translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                  <fieldset aria-label="בחירת עמוד לדוגמה" className="hero-examples">
                    {examples.map((example, i) => (
                      <button
                        key={example.business.slug}
                        type="button"
                        aria-pressed={active === example}
                        onClick={() => {
                          setManual(true);
                          setSlide(i);
                        }}
                      >
                        <span className="hero-indicator" aria-hidden />
                        {example.label}
                      </button>
                    ))}
                  </fieldset>
                </div>
              </div>
            </div>
            <HeroVisual
              business={active.business}
              intro={!manual && slide === 0}
              onAdvance={manual ? undefined : advance}
            />
          </div>
        </section>

        {/* 2 — Benefits strip */}
        <section id="benefits" aria-labelledby="benefits-title" className="landing-benefits">
          <h2 id="benefits-title" className="sr-only">
            {t.valueTitle}
          </h2>
          <Container>
            <ul className="grid grid-cols-1 sm:grid-cols-3">
              {t.values.slice(0, 3).map((v, i) => {
                const Icon = valueIcons[i] ?? Tag;
                return (
                  <li key={v.title} className="benefit">
                    <span className="benefit-icon">
                      <Icon className="size-6" strokeWidth={1.9} aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[1.1rem] leading-tight font-extrabold sm:text-[1.3rem]">{v.title}</p>
                      <p className="mt-1 text-[14px] leading-snug text-muted">{t.valueNotes[i]}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Container>
        </section>

        {/* 3 — How it works: full width, three illustrated steps */}
        <HowItWorks />

        {/* 4 — Product preview: both sides, the customer side live in a phone */}
        <section aria-labelledby="preview-title" className="landing-product">
          <div className="how-wrap py-16 lg:py-24">
            <SectionTitle id="preview-title" className="text-center text-[2.25rem] sm:text-[3rem]">
              {t.previewTitle}
            </SectionTitle>
            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <Reveal className="product-example">
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-accent">{t.previewOwnerTitle}</p>
                  <p className="mt-2 max-w-[34ch] text-[1.35rem] leading-snug font-bold">
                    {t.previewOwnerBody}
                  </p>
                </div>
                <div className="laptop-frame w-full">
                  <CalendarPreview className="hidden sm:block" />
                  <AgendaPreview className="sm:hidden" />
                </div>
              </Reveal>
              <Reveal className="product-example">
                <div className="text-center">
                  <p className="text-[13px] font-bold tracking-wide text-accent-ink">
                    {t.previewCustomerTitle}
                  </p>
                  <p className="mt-2 max-w-[30ch] text-[1.35rem] leading-snug font-bold">
                    {t.previewCustomerBody}
                  </p>
                </div>
                <LiveDemo width="clamp(240px, 21vw, 290px)" label={`${t.previewCustomerLabel}: הדגמה חיה`} />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Sponsored: renders nothing unless the admin switched the home-page ad spot on. */}
        <Container>
          <AdSlot placement="landing_page" className="mx-auto max-w-3xl" />
        </Container>

        {/* 5 — FAQ + final CTA */}
        <section id="faq" aria-labelledby="faq-title" className="bg-white">
          <Container className="grid grid-cols-1 gap-10 py-16 lg:grid-cols-[1fr_1.3fr] lg:gap-20 lg:py-24">
            <SectionTitle id="faq-title" className="text-[2.25rem] sm:text-[3rem]">
              {t.faqTitle}
            </SectionTitle>
            <Faq items={t.faq} />
          </Container>
          <CtaBand />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Main section heading, opened by the orange 9line slash. */
function SectionTitle({
  id,
  className = '',
  children,
}: {
  id?: string;
  className?: string;
  children: string;
}) {
  return (
    <h2 id={id} className={`leading-tight font-black tracking-tight text-balance ${className}`}>
      <Slashed text={children} />
    </h2>
  );
}

/** Accordion: one button per question, animated height, plus turning into minus. */
function Faq({ items }: { items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const base = useId();
  return (
    <div className="faq-list">
      {items.map((f, i) => {
        const isOpen = open === i;
        const btn = `${base}-q${i}`;
        const panel = `${base}-a${i}`;
        return (
          <div key={f.q} className="faq-item" data-open={isOpen}>
            <h3>
              <button
                type="button"
                id={btn}
                aria-expanded={isOpen}
                aria-controls={panel}
                onClick={() => setOpen(isOpen ? null : i)}
                className="group flex min-h-16 w-full items-center justify-between gap-4 py-4 text-start text-[1.15rem] font-bold transition-colors duration-[var(--duration-fast)] hover:text-ink/70"
              >
                {f.q}
                <span
                  aria-hidden
                  className={`relative flex size-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--duration-normal)] ${
                    isOpen ? 'border-accent bg-accent text-white' : 'border-line group-hover:border-accent/50'
                  }`}
                >
                  <span className="absolute h-0.5 w-3.5 rounded-full bg-current" />
                  <span
                    className={`absolute h-3.5 w-0.5 rounded-full bg-current transition-transform duration-[var(--duration-normal)] ${isOpen ? 'scale-y-0 rotate-90' : ''}`}
                  />
                </span>
              </button>
            </h3>
            <div
              id={panel}
              inert={!isOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out)] ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
            >
              <div className="overflow-hidden">
                <p className="max-w-prose pb-6 text-[16px] text-ink/75">{f.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Final call to action: black half with the offer, the other half a photo of a business owner at work. */
function CtaBand() {
  return (
    <div className="landing-cta grid overflow-hidden bg-ink text-white md:grid-cols-2">
      <div className="relative order-first h-52 md:order-last md:h-auto md:min-h-[22rem]">
        <img
          src="/images/hero/nail-artist.webp"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover object-[72%_35%]"
        />
        {/* Blends the photo into the black half (below on phones, beside it on wider screens). */}
        <span
          aria-hidden
          className="absolute inset-0 bg-linear-to-t from-ink via-ink/30 to-transparent md:hidden"
        />
        <span
          aria-hidden
          className="absolute inset-0 hidden bg-linear-to-l from-ink via-ink/45 to-transparent md:block"
        />
      </div>
      <div className="relative flex flex-col items-start justify-center gap-6 px-7 pt-2 pb-10 sm:px-12 md:py-14">
        <div>
          <h2 className="text-[2rem] leading-tight font-black tracking-tight text-balance sm:text-[2.75rem]">
            <Slashed text={t.ctaTitle} />
          </h2>
          <p className="mt-2 text-[16px] text-white/70">{t.ctaBody}</p>
        </div>
        <LinkButton to="/register" size="xl" className="swap-trigger w-full sm:w-auto">
          <SwapLabel label={he.nav.startFree} next={he.nav.startFreeHover} />
        </LinkButton>
      </div>
    </div>
  );
}
