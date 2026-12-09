import { he } from '@9line/shared/i18n';
import { ArrowLeft, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { CalendarMock, PhoneBookingMock } from '../components/Mockups';
import { SiteFooter, SiteHeader, SkipLink } from '../components/SiteChrome';
import { Container, LinkButton } from '../components/ui';
import { useTitle } from '../lib/useTitle';

const t = he.landing;

export function Landing() {
  useTitle(he.meta.siteTitle);
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main">
        {/* 1 — Hero */}
        <section aria-labelledby="hero-title" className="border-b border-line">
          <Container className="grid grid-cols-1 items-center gap-10 py-10 sm:py-16 lg:grid-cols-[1.25fr_1fr] lg:gap-16 lg:py-24">
            <div className="fade-in">
              <h1
                id="hero-title"
                className="text-[3.25rem] font-extrabold leading-[1.02] tracking-tight sm:text-7xl lg:text-display"
              >
                {t.heroLine1}
                <br />
                <span className="relative inline-block">
                  {t.heroLine2}
                  <span aria-hidden className="absolute -bottom-1 start-0 h-2 w-full bg-accent sm:h-3" />
                </span>
              </h1>
              <p className="mt-6 max-w-[38ch] text-xl text-graphite sm:text-2xl">{t.heroSubtitle}</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <LinkButton to="/register" size="lg" className="w-full sm:w-auto">
                  {he.nav.startFree}
                </LinkButton>
                <Link
                  to="/b/demo-barber"
                  className="inline-flex min-h-11 items-center justify-center gap-1 px-2 text-[17px] font-bold underline underline-offset-4 hover:no-underline"
                >
                  {t.heroSecondary}
                  <ArrowLeft className="icon-dir size-5" aria-hidden />
                </Link>
              </div>
            </div>
            <div className="flex justify-center lg:justify-end">
              <PhoneBookingMock />
            </div>
          </Container>
        </section>

        {/* 2 — Value strip */}
        <section id="benefits" aria-labelledby="benefits-title" className="on-dark bg-ink text-white">
          <h2 id="benefits-title" className="sr-only">
            {t.valueTitle}
          </h2>
          <Container className="grid grid-cols-2 gap-px py-2 lg:grid-cols-4">
            {t.values.map((v) => (
              <div key={v.title} className="py-6 pe-4 lg:py-10">
                <p className="text-2xl font-extrabold sm:text-3xl">
                  <span className="text-accent">/ </span>
                  {v.title}
                </p>
                <p className="mt-2 text-[15px] text-white/80">{v.body}</p>
              </div>
            ))}
          </Container>
        </section>

        {/* 3 — How it works */}
        <section id="how" aria-labelledby="how-title">
          <Container className="py-16 lg:py-24">
            <h2 id="how-title" className="text-4xl font-extrabold tracking-tight sm:text-5xl">
              {t.howTitle}
            </h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
              {t.steps.map((s, i) => (
                <li key={s.title} className="border-t-2 border-ink pt-5">
                  <span dir="ltr" className="text-[15px] font-bold text-muted">
                    0{i + 1}
                  </span>
                  <h3 className="mt-2 text-2xl font-bold">{s.title}</h3>
                  <p className="mt-2 text-[17px] text-graphite">{s.body}</p>
                </li>
              ))}
            </ol>
          </Container>
        </section>

        {/* 4 — Product preview */}
        <section aria-labelledby="preview-title" className="bg-cloud">
          <Container className="grid grid-cols-1 items-center gap-10 py-16 lg:grid-cols-[1fr_1.4fr] lg:py-24">
            <div>
              <h2 id="preview-title" className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                {t.previewTitle}
              </h2>
              <p className="mt-4 max-w-[40ch] text-[17px] text-graphite">{t.previewBody}</p>
            </div>
            <CalendarMock />
          </Container>
        </section>

        {/* 5 — FAQ + CTA */}
        <section id="faq" aria-labelledby="faq-title">
          <Container className="grid grid-cols-1 gap-12 py-16 lg:grid-cols-[1.4fr_1fr] lg:py-24">
            <div>
              <h2 id="faq-title" className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                {t.faqTitle}
              </h2>
              <div className="mt-8 border-t border-ink">
                {t.faq.map((f) => (
                  <details key={f.q} className="group border-b border-line">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                      {f.q}
                      <Plus
                        className="size-5 shrink-0 transition-transform duration-[var(--duration-fast)] group-open:rotate-45"
                        aria-hidden
                      />
                    </summary>
                    <p className="max-w-prose pb-5 text-[17px] text-graphite">{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
            <aside
              aria-labelledby="cta-title"
              className="on-dark flex flex-col justify-between gap-8 self-start rounded-[var(--radius-media)] bg-ink p-8 text-white"
            >
              <div>
                <h2 id="cta-title" className="text-3xl font-extrabold">
                  {t.ctaTitle}
                </h2>
                <p className="mt-2 text-white/80">{t.ctaBody}</p>
              </div>
              <LinkButton to="/register" size="lg" className="w-full">
                {he.nav.startFree}
              </LinkButton>
            </aside>
          </Container>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
