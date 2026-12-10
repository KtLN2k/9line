import { SAMPLE_SLUG } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  AppWindow,
  ArrowRight,
  CalendarCheck,
  Infinity as InfinityIcon,
  Laptop,
  Store,
  Tag,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { HeroVisual } from '../components/landing/HeroVisual';
import { LiveDemo } from '../components/landing/LiveDemo';
import { AgendaPreview, CalendarPreview, DemoCaption } from '../components/landing/Previews';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { Container, LinkButton, Reveal, SkipLink } from '../components/ui';
import { HERO_PHOTO } from '../content/hero';
import { useTitle } from '../lib/useTitle';

const t = he.landing;
const valueIcons = [Tag, InfinityIcon, AppWindow];
const stepIcons = [Store, CalendarCheck, Laptop];

export function Landing() {
  useTitle(he.meta.siteTitle);
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main">
        {/* 1 — Hero */}
        <section aria-labelledby="hero-title" className="landing-hero bg-paper">
          <div className="landing-hero-grid">
            <div className="landing-hero-copy fade-in">
              <h1 id="hero-title" className="landing-hero-heading font-black tracking-[-0.045em]">
                <span className="block">{t.heroLine1}</span>
                <span className="block">{t.heroLine2}</span>
              </h1>
              <p className="mt-4 text-[1.15rem] leading-snug text-ink/75 sm:text-[1.5rem]">
                {t.heroSubtitle}
              </p>
              <div className="mt-7 flex flex-col items-start gap-3">
                <LinkButton
                  to="/register"
                  size="xl"
                  className="w-full max-w-[26rem] rounded-lg! text-[1.45rem]! sm:text-[1.7rem]!"
                >
                  {he.nav.startFree}
                </LinkButton>
                <Link
                  to={`/b/${SAMPLE_SLUG}`}
                  className="group inline-flex min-h-11 items-center justify-center gap-1.5 px-2 text-[17px] font-bold"
                >
                  <span className="underline decoration-2 underline-offset-[6px] group-hover:decoration-accent">
                    {t.heroSecondary}
                  </span>
                  <ArrowRight
                    className="icon-dir size-5 transition-transform group-hover:-translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </div>
            </div>
            <HeroVisual />
          </div>
        </section>

        {/* 2 — Benefits strip */}
        <section
          id="benefits"
          aria-labelledby="benefits-title"
          className="landing-benefits bg-ink text-white"
        >
          <h2 id="benefits-title" className="sr-only">
            {t.valueTitle}
          </h2>
          <Container>
            <ul className="grid grid-cols-1 sm:grid-cols-3">
              {t.values.slice(0, 3).map((v, i) => {
                const Icon = valueIcons[i] ?? Tag;
                return (
                  <li
                    key={v.title}
                    className="flex items-center justify-center gap-4 border-b border-white/20 py-4 sm:border-b-0 sm:border-e sm:last:border-e-0 sm:py-6"
                  >
                    <Icon className="size-9 shrink-0 text-white" strokeWidth={1.75} aria-hidden />
                    <div>
                      <p className="text-[1.15rem] font-extrabold sm:text-[1.4rem]">{v.title}</p>
                      {i === 0 && <p className="text-xs text-white/80">{t.values[3]?.title}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Container>
        </section>

        {/* 3 — How it works */}
        <section id="how" aria-labelledby="how-title" className="bg-white">
          <Container className="grid grid-cols-1 items-center gap-8 py-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:py-10">
            <div>
              <SectionTitle id="how-title" className="text-[2rem] sm:text-[2.5rem]">
                {t.howTitle}
              </SectionTitle>
              <ol className="mt-5 flex flex-col">
                {t.steps.map((s, i) => {
                  const Icon = stepIcons[i] ?? Store;
                  return (
                    <Reveal as="li" key={s.title} className="flex items-center gap-4 py-4">
                      <span
                        dir="ltr"
                        className="w-14 shrink-0 border-e border-line pe-3 text-[2.25rem] leading-none font-black text-accent"
                      >
                        0{i + 1}
                      </span>
                      <div className="flex-1">
                        <h3 className="flex items-center gap-2 text-[1.35rem] font-extrabold">
                          <Icon className="size-6 shrink-0" strokeWidth={1.75} aria-hidden />
                          {s.title}
                        </h3>
                        <p className="mt-1 text-[16px] text-muted">{s.body}</p>
                      </div>
                    </Reveal>
                  );
                })}
              </ol>
            </div>
            <Reveal>
              <CalendarPreview className="hidden md:block" />
              <AgendaPreview className="md:hidden" />
              <DemoCaption>{t.previewOwnerLabel}</DemoCaption>
            </Reveal>
          </Container>
        </section>

        {/* 4 — Product preview: both sides, the customer side live in a phone */}
        <section aria-labelledby="preview-title" className="bg-paper">
          <Container className="py-16 lg:py-24">
            <SectionTitle id="preview-title" className="max-w-[22ch] text-[2.25rem] sm:text-[3rem]">
              {t.previewTitle}
            </SectionTitle>
            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <Reveal className="flex flex-col gap-8 rounded-[var(--radius-media)] bg-ink p-7 text-white sm:p-10">
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-accent">{t.previewOwnerTitle}</p>
                  <p className="mt-2 max-w-[34ch] text-[1.35rem] leading-snug font-bold">
                    {t.previewOwnerBody}
                  </p>
                </div>
                <div className="my-auto rounded-xl bg-white p-3 text-ink">
                  <CalendarPreview className="hidden sm:block" />
                  <AgendaPreview className="sm:hidden" />
                </div>
              </Reveal>
              <Reveal className="flex flex-col items-center gap-8 rounded-[var(--radius-media)] border border-line bg-white p-7 sm:p-10">
                <div className="self-stretch">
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
          </Container>
        </section>

        {/* 5 — FAQ + final CTA */}
        <section id="faq" aria-labelledby="faq-title" className="bg-white">
          <Container className="grid grid-cols-1 gap-10 py-16 lg:grid-cols-[1fr_1.3fr] lg:gap-20 lg:py-24">
            <SectionTitle id="faq-title" className="text-[2.25rem] sm:text-[3rem]">
              {t.faqTitle}
            </SectionTitle>
            <Faq items={t.faq} />
          </Container>
          <Container className="pb-16 lg:pb-24">
            <CtaBand />
          </Container>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

/** Main section heading, finished with the thick orange slash used across 9line pages. */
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
    <h2 id={id} className={`leading-tight font-black tracking-tight ${className}`}>
      <Slashed text={children} />
    </h2>
  );
}

/** Text followed by the slash; the last word and the slash never wrap apart. */
function Slashed({ text }: { text: string }) {
  const cut = text.lastIndexOf(' ');
  return (
    <>
      {cut > 0 && text.slice(0, cut + 1)}
      <span className="whitespace-nowrap">
        {text.slice(cut + 1)}
        <span aria-hidden className="heading-slash" />
      </span>
    </>
  );
}

/** Accordion: one button per question, animated height, plus turning into minus. */
function Faq({ items }: { items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const base = useId();
  return (
    <div className="border-t-2 border-ink">
      {items.map((f, i) => {
        const isOpen = open === i;
        const btn = `${base}-q${i}`;
        const panel = `${base}-a${i}`;
        return (
          <div key={f.q} className="border-b border-line">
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
                    isOpen ? 'border-ink bg-ink text-white' : 'border-line group-hover:border-ink/40'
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
    <div className="grid overflow-hidden rounded-[var(--radius-media)] bg-ink text-white md:grid-cols-2">
      <div className="relative order-first h-52 md:order-last md:h-auto md:min-h-[22rem]">
        <img
          src={HERO_PHOTO.src}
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
          <h2 className="text-[2rem] leading-tight font-black tracking-tight sm:text-[2.75rem]">
            <Slashed text={t.ctaTitle} />
          </h2>
          <p className="mt-2 text-[16px] text-white/70">{t.ctaBody}</p>
        </div>
        <LinkButton to="/register" size="xl" className="w-full sm:w-auto">
          {he.nav.startFree}
        </LinkButton>
      </div>
    </div>
  );
}
