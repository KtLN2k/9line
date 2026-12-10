import { he } from '@9line/shared/i18n';
import { Menu, X } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { useSession } from '../lib/session';
import { Container, LinkButton, Logo } from './ui';

const anchors = [
  { href: '/#how', label: he.nav.howItWorks },
  { href: '/#benefits', label: he.nav.benefits },
  { href: '/#faq', label: he.nav.faq },
];

export function SiteHeader() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { user } = useSession();
  const close = () => dialog.current?.close();
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-white/92 backdrop-blur-md">
      <Container className="flex h-16 items-center gap-6">
        <Link to="/" aria-label={he.a11y.homeLink} className="shrink-0">
          <Logo className="h-7 w-auto sm:h-8" />
        </Link>
        <nav aria-label={he.a11y.mainNav} className="hidden flex-1 items-center justify-center gap-1 md:flex">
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
              <LinkButton to="/register">{he.nav.startFree}</LinkButton>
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
  );
}

export function SiteFooter() {
  const links = [
    { to: '/privacy', label: he.footer.privacy },
    { to: '/terms', label: he.footer.terms },
    { to: '/accessibility', label: he.footer.accessibility },
    { to: '/contact', label: he.footer.contact },
  ];
  return (
    <footer className="bg-ink text-white">
      <Container className="flex flex-col gap-8 py-12 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <Logo tone="dark" className="h-8 w-auto self-start" />
          <p className="text-[15px] text-white/70">{he.footer.tagline}</p>
        </div>
        <nav aria-label={he.a11y.legalNav} className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="py-2 text-[15px] text-white/80 hover:text-white">
              {l.label}
            </Link>
          ))}
        </nav>
      </Container>
    </footer>
  );
}
