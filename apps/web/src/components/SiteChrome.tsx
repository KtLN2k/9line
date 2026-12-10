import { SAMPLE_SLUG } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../lib/session';
import { Container, LinkButton, Logo, SwapLabel } from './ui';

const anchors = [
  { href: '/#how', label: he.nav.howItWorks },
  { href: '/#benefits', label: he.nav.benefits },
  { href: '/#faq', label: he.nav.faq },
];

/** True once the page is scrolled past a few pixels (with hysteresis, so it never flickers). */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setScrolled((was) => (was ? window.scrollY > 4 : window.scrollY > 24));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return scrolled;
}

/**
 * Site header. It is fixed over a spacer of its full height, so when it shrinks on scroll the
 * page content never moves.
 */
export function SiteHeader() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { user } = useSession();
  const scrolled = useScrolled();
  const close = () => dialog.current?.close();
  return (
    <div className="h-16">
      <header
        data-scrolled={scrolled || undefined}
        className={`fixed inset-x-0 top-0 z-30 border-b bg-white/92 backdrop-blur-md transition-[height,box-shadow,border-color] duration-[250ms] ease-[var(--ease-out)] ${
          scrolled ? 'h-14 border-line shadow-[0_8px_24px_-18px_rgb(0_0_0/0.35)]' : 'h-16 border-line/70'
        }`}
      >
        <Container className="flex h-full items-center gap-6">
          <Link to="/" aria-label={he.a11y.homeLink} className="shrink-0">
            <Logo
              className={`h-7 w-auto origin-right transition-transform duration-[250ms] ease-[var(--ease-out)] sm:h-8 ${scrolled ? 'scale-[0.86]' : ''}`}
            />
          </Link>
          <nav
            aria-label={he.a11y.mainNav}
            className="hidden flex-1 items-center justify-center gap-1 md:flex"
          >
            {anchors.map((a) => (
              <a
                key={a.href}
                href={a.href}
                className="rounded-md px-3 py-2 text-[15px] font-medium text-ink/80 hover:text-ink"
              >
                {a.label}
              </a>
            ))}
          </nav>
          <div className="ms-auto hidden items-center gap-2 md:flex">
            {user ? (
              <LinkButton to="/app" variant="dark">
                {he.nav.dashboard}
              </LinkButton>
            ) : (
              <>
                <Link to="/login" className="rounded-md px-3 py-2 text-[15px] font-bold hover:bg-ink/5">
                  {he.nav.login}
                </Link>
                <LinkButton to="/register" className="swap-trigger">
                  <SwapLabel label={he.nav.startFree} next={he.nav.startFreeHover} />
                </LinkButton>
              </>
            )}
          </div>
          <button
            type="button"
            className="ms-auto inline-flex size-11 items-center justify-center rounded-md md:hidden"
            aria-label={he.a11y.openMenu}
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
          >
            <Menu className="size-6" aria-hidden />
          </button>
        </Container>
        <dialog
          ref={dialog}
          aria-label={he.a11y.mainNav}
          className="drawer m-0 ms-auto h-dvh max-h-none w-[min(22rem,100vw)] max-w-none bg-white p-0"
        >
          <div className="flex h-full flex-col p-5">
            <div className="mb-6 flex items-center justify-between">
              <Logo className="h-7 w-auto" />
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-md"
                aria-label={he.a11y.closeMenu}
                onClick={close}
              >
                <X className="size-6" aria-hidden />
              </button>
            </div>
            <nav aria-label={he.a11y.mainNav} className="flex flex-col">
              {[
                ...anchors,
                user ? { href: '/app', label: he.nav.dashboard } : { href: '/login', label: he.nav.login },
              ].map((a) => (
                <a
                  key={a.href}
                  href={a.href}
                  onClick={close}
                  className="border-b border-line py-4 text-xl font-bold"
                >
                  {a.label}
                </a>
              ))}
            </nav>
            {!user && (
              <LinkButton to="/register" size="lg" className="mt-auto w-full" onClick={close}>
                {he.nav.startFree}
              </LinkButton>
            )}
          </div>
        </dialog>
      </header>
    </div>
  );
}

export function SiteFooter() {
  const product = [
    { href: '/#how', label: he.nav.howItWorks },
    { href: '/#benefits', label: he.nav.benefits },
    { href: '/#faq', label: he.nav.faq },
    { href: `/b/${SAMPLE_SLUG}`, label: 'עמוד לדוגמה' },
  ];
  const account = [
    { href: '/register', label: he.nav.startFree },
    { href: '/login', label: he.nav.login },
    { href: '/contact', label: he.footer.contact },
  ];
  const legal = [
    { href: '/privacy', label: he.footer.privacy },
    { href: '/terms', label: he.footer.terms },
    { href: '/accessibility', label: he.footer.accessibility },
  ];
  const link = 'inline-block py-1.5 text-[15px] text-white/75 transition-colors hover:text-white';
  const col = (title: string, items: { href: string; label: string }[], label: string) => (
    <nav aria-label={label}>
      <p className="mb-2 text-[13px] font-bold tracking-wide text-white/45">{title}</p>
      <ul>
        {items.map((l) => (
          <li key={l.href}>
            {l.href.startsWith('/#') ? (
              <a href={l.href} className={link}>
                {l.label}
              </a>
            ) : (
              <Link to={l.href} className={link}>
                {l.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
  return (
    <footer className="bg-ink text-white">
      <Container className="grid grid-cols-2 gap-x-6 gap-y-9 py-12 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
          <Logo tone="dark" className="h-8 w-auto self-start" />
          <p className="max-w-[30ch] text-[15px] text-white/70">{he.footer.tagline}</p>
          <p className="max-w-[34ch] text-[13px] text-white/50">
            עמוד עסקי, קביעת תורים ויומן. בלי עמלות ובלי מנוי.
          </p>
        </div>
        {col('המוצר', product, 'המוצר')}
        {col('חשבון וקשר', account, 'חשבון ויצירת קשר')}
        {col('מידע משפטי', legal, he.a11y.legalNav)}
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-1 py-5 text-[13px] text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} 9line. כל הזכויות שמורות.</p>
          <p>נבנה בישראל, בעברית, מימין לשמאל.</p>
        </Container>
      </div>
    </footer>
  );
}
