import { he } from '@9line/shared/i18n';
import { Menu, X } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { Container, LinkButton, Logo } from './ui';

const anchors = [
  { href: '/#how', label: he.nav.howItWorks },
  { href: '/#benefits', label: he.nav.benefits },
  { href: '/#faq', label: he.nav.faq },
];

export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-3 focus:text-white"
    >
      {he.a11y.skipToContent}
    </a>
  );
}

export function SiteHeader() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur-sm">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link to="/" aria-label={he.a11y.homeLink} className="shrink-0">
          <Logo className="h-11 w-auto" />
        </Link>
        <nav aria-label={he.a11y.mainNav} className="hidden flex-1 items-center gap-1 md:flex">
          {anchors.map((a) => (
            <a
              key={a.href}
              href={a.href}
              className="rounded-md px-3 py-2 text-[15px] font-medium hover:bg-cloud"
            >
              {a.label}
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link to="/login" className="rounded-md px-3 py-2 text-[15px] font-medium hover:bg-cloud">
            {he.nav.login}
          </Link>
          <LinkButton to="/register">{he.nav.startFree}</LinkButton>
        </div>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-md md:hidden"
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
        className="m-0 ms-auto h-dvh max-h-none w-[min(22rem,100vw)] max-w-none bg-white p-0"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        onKeyDown={() => {}}
      >
        <div className="flex h-full flex-col gap-2 p-5">
          <div className="mb-4 flex items-center justify-between">
            <Logo className="h-10 w-auto" />
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-md"
              aria-label={he.a11y.closeMenu}
              onClick={() => dialog.current?.close()}
            >
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <nav aria-label={he.a11y.mainNav} className="flex flex-col">
            {[...anchors, { href: '/login', label: he.nav.login }].map((a) => (
              <a
                key={a.href}
                href={a.href}
                onClick={() => dialog.current?.close()}
                className="border-b border-line py-4 text-lg font-medium"
              >
                {a.label}
              </a>
            ))}
          </nav>
          <LinkButton
            to="/register"
            size="lg"
            className="mt-6 w-full"
            onClick={() => dialog.current?.close()}
          >
            {he.nav.startFree}
          </LinkButton>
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
    <footer className="on-dark bg-ink text-white">
      <Container className="flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between">
        <Logo tone="dark" className="h-10 w-auto" />
        <nav aria-label="קישורים משפטיים" className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="py-2 text-[15px] text-white/85 hover:text-white hover:underline"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </Container>
    </footer>
  );
}
