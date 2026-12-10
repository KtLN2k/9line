import { he } from '@9line/shared/i18n';
import {
  AppWindow,
  ArrowRight,
  CalendarCheck,
  Infinity as InfinityIcon,
  Laptop,
  Plus,
  Store,
  Tag,
} from 'lucide-react';
import { Link } from 'react-router';
import { HeroVisual } from '../components/landing/HeroVisual';
import { AgendaPreview, CalendarPreview, DemoCaption, PhonePreview } from '../components/landing/Previews';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { Container, LinkButton, Reveal, SkipLink } from '../components/ui';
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
                  to="/b/demo-barber"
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
              <h2
                id="how-title"
                className="text-[2rem] leading-tight font-black tracking-tight sm:text-[2.5rem]"
              >
                {t.howTitle}
              </h2>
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

        {/* 4 — Product preview: both sides */}
        <section aria-labelledby="preview-title" className="bg-paper">
          <Container className="py-16 lg:py-24">
            <h2
              id="preview-title"
              className="max-w-[20ch] text-[2.25rem] leading-tight font-black tracking-tight sm:text-[3rem]"
            >
              {t.previewTitle}
            </h2>
            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Reveal className="flex flex-col justify-between gap-8 rounded-[var(--radius-media)] bg-ink p-7 text-white sm:p-10">
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-accent">{t.previewOwnerTitle}</p>
                  <p className="mt-2 max-w-[34ch] text-[1.35rem] leading-snug font-bold">
                    {t.previewOwnerBody}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-3 text-ink">
                  <AgendaPreview />
                </div>
              </Reveal>
              <Reveal className="flex flex-col justify-between gap-8 overflow-hidden rounded-[var(--radius-media)] border border-line bg-white p-7 sm:flex-row sm:items-end sm:p-10">
                <div className="self-start">
                  <p className="text-[13px] font-bold tracking-wide text-accent-hover">
                    {t.previewCustomerTitle}
                  </p>
                  <p className="mt-2 max-w-[26ch] text-[1.35rem] leading-snug font-bold">
                    {t.previewCustomerBody}
                  </p>
                </div>
                <PhonePreview className="mx-auto -mb-16 shrink-0 sm:mx-0 sm:-mb-24" />
              </Reveal>
            </div>
          </Container>
        </section>

        {/* 5 — FAQ + final CTA */}
        <section id="faq" aria-labelledby="faq-title" className="bg-white">
          <Container className="grid grid-cols-1 gap-12 py-16 lg:grid-cols-[1fr_1.3fr] lg:gap-20 lg:py-24">
            <h2
              id="faq-title"
              className="text-[2.25rem] leading-tight font-black tracking-tight sm:text-[3rem]"
            >
              {t.faqTitle}
            </h2>
            <div className="border-t-2 border-ink">
              {t.faq.map((f) => (
                <details key={f.q} className="group border-b border-line">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[1.15rem] font-bold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Plus
                      className="size-5 shrink-0 transition-transform duration-[var(--duration-normal)] group-open:rotate-45"
                      aria-hidden
                    />
                  </summary>
                  <p className="max-w-prose pb-6 text-[16px] text-ink/75">{f.a}</p>
                </details>
              ))}
            </div>
          </Container>
          <Container className="pb-16 lg:pb-24">
            <div className="flex flex-col items-start gap-6 rounded-[var(--radius-media)] bg-ink px-7 py-10 text-white sm:flex-row sm:items-center sm:justify-between sm:px-12 sm:py-14">
              <div>
                <h2 className="text-[2rem] leading-tight font-black tracking-tight sm:text-[2.75rem]">
                  {t.ctaTitle}
                </h2>
                <p className="mt-2 text-[16px] text-white/70">{t.ctaBody}</p>
              </div>
              <LinkButton to="/register" size="xl" className="w-full shrink-0 sm:w-auto">
                {he.nav.startFree}
              </LinkButton>
            </div>
          </Container>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
