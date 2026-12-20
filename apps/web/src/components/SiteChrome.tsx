import { BARBER_SAMPLE_SLUG, SAMPLE_SLUG } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CircleHelp, House, LayoutDashboard, Menu, Plus, Sparkles } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { isNativeApp } from '../lib/native';
import { prefersReducedMotion, scrollToSection } from '../lib/scroll';
import { useSession } from '../lib/session';
import { useSectionSpy } from '../lib/useSectionSpy';
import { BottomNav, BottomNavSpacer } from '../routes/app/BottomNav';
import { MyBookingsButton, MyBookingsDialog, openMyBookingsLookup } from './MyBookingsLookup';
import { Container, LinkButton, Logo, SwapLabel } from './ui';
import { ArrowForward } from './ui/DirIcons';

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

const headerLink =
  'rounded-md px-3 py-2 text-[15px] font-semibold transition-colors duration-[var(--duration-hover)] hover:bg-ink/5';

/** Passed through the drawer's close so the lookup opens once the drawer has slid away. */
const MY_BOOKINGS = ':my-bookings';

/** Three bars that fold into an X. Purely visual: the button around it carries the name. */
function MenuGlyph({ open }: { open: boolean }) {
  return (
    <span aria-hidden className="menu-glyph" data-open={open || undefined}>
      <span />
      <span />
      <span />
    </span>
  );
}

/**
 * Site header. It is fixed over a spacer of its full height, so when it shrinks on scroll the
 * page content never moves. On phones the menu opens as a drawer from the left, the side of its
 * button (logo on the right, menu on the left in RTL).
 */
export function SiteHeader() {
  const { user } = useSession();
  const scrolled = useScrolled();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [myOpen, setMyOpen] = useState(false);
  const menuButton = useRef<HTMLElement>(null);
  const onHome = location.pathname === '/';
  const section = useSectionSpy(['how', 'faq'], onHome);
  const goToSection = (e: React.MouseEvent, href: string) => {
    if (!onHome || !href.startsWith('/#')) return;
    e.preventDefault();
    scrollToSection(href.slice(2));
  };
  return (
    <div className="h-16">
      <header
        data-site-header=""
        data-scrolled={scrolled || undefined}
        className={`fixed inset-x-0 top-0 z-30 border-b bg-white/92 backdrop-blur-md transition-[height,box-shadow,border-color] duration-[250ms] ease-[var(--ease-out)] ${
          scrolled ? 'h-14 border-line shadow-[0_6px_14px_-12px_rgb(0_0_0/0.18)]' : 'h-16 border-line/70'
        }`}
      >
        <Container className="flex h-full items-center gap-6">
          <Link to="/" aria-label={he.a11y.homeLink} className="shrink-0">
            <Logo
              tone={onHome ? 'dark' : 'light'}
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
                onClick={(e) => goToSection(e, a.href)}
                className="rounded-md px-3 py-2 text-[15px] font-medium text-ink/75 transition-colors duration-[var(--duration-hover)] hover:text-ink"
              >
                {a.label}
              </a>
            ))}
          </nav>
          <div className="ms-auto hidden items-center gap-2 md:flex">
            <MyBookingsButton className={headerLink} />
            {user ? (
              <LinkButton to="/app" variant="primary">
                {he.nav.dashboard}
              </LinkButton>
            ) : (
              <>
                <Link to="/login" className={headerLink}>
                  {he.nav.login}
                </Link>
                <LinkButton to="/register" className="swap-trigger">
                  <SwapLabel label={he.nav.startFree} next={he.nav.startFreeHover} />
                </LinkButton>
              </>
            )}
          </div>
          <div className="ms-auto flex items-center md:hidden">
            <MyBookingsButton className="rounded-md px-3 py-2 text-[15px] font-semibold" />
            {!user && (
              <Link to="/login" className="rounded-md px-3 py-2 text-[15px] font-semibold">
                {he.nav.login}
              </Link>
            )}
          </div>
        </Container>
      </header>
      {/* Phones: the floating tab bar; "עוד" opens the full menu. */}
      <BottomNav
        label={he.a11y.mainNav}
        active={menuOpen ? 3 : !onHome ? -1 : section === 'faq' ? 2 : section === 'how' ? 1 : 0}
        items={[
          {
            to: '/',
            label: 'בית',
            Icon: House,
            onClick: (e) => {
              if (!onHome) return;
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            },
          },
          {
            href: '/#how',
            label: 'שלבים',
            Icon: Sparkles,
            onClick: (e) => goToSection(e, '/#how'),
          },
          { href: '/#faq', label: 'שאלות', Icon: CircleHelp, onClick: (e) => goToSection(e, '/#faq') },
          {
            label: 'עוד',
            Icon: Menu,
            popup: true,
            expanded: menuOpen,
            onClick: () => setMenuOpen(true),
            ref: menuButton,
          },
        ]}
        center={
          user
            ? { to: '/app', label: 'ניהול', Icon: LayoutDashboard, caption: true }
            : { to: '/register', label: 'פתיחת עסק', Icon: Plus, caption: true }
        }
      />
      <NavDrawer
        open={menuOpen}
        onClosed={(target) => {
          setMenuOpen(false);
          if (target === MY_BOOKINGS) {
            openMyBookingsLookup(() => setMyOpen(true));
            return;
          }
          if (target && onHome && scrollToSection(target)) return;
          menuButton.current?.focus();
        }}
        user={!!user}
        onHome={onHome}
      />
      <MyBookingsDialog
        open={myOpen}
        onClose={() => {
          setMyOpen(false);
          menuButton.current?.focus();
        }}
      />
    </div>
  );
}

/**
 * The phone menu: a native modal dialog (focus stays inside, Escape works) that slides in from the
 * left over a dimmed page. Closing plays the slide out first; a section link then glides to its
 * section once the page can scroll again.
 */
function NavDrawer({
  open,
  onClosed,
  user,
  onHome,
}: {
  open: boolean;
  onClosed: (sectionId: string | null) => void;
  user: boolean;
  onHome: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [morphed, setMorphed] = useState(false);
  const pending = useRef<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d || !open || d.open) return;
    d.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => setMorphed(true));
    return () => {
      cancelAnimationFrame(raf);
      root.style.overflow = before;
    };
  }, [open]);

  const close = (sectionId: string | null = null) => {
    const d = ref.current;
    if (!d?.open || closing) return;
    pending.current = sectionId;
    setMorphed(false);
    setClosing(true);
    const finish = () => {
      d.close();
      setClosing(false);
      // The page unlocks before the scroll starts.
      document.documentElement.style.overflow = '';
      onClosed(pending.current);
    };
    if (prefersReducedMotion()) finish();
    else window.setTimeout(finish, DRAWER_MS);
  };

  const items = [
    ...anchors,
    user ? { href: '/app', label: he.nav.dashboard } : { href: '/login', label: he.nav.login },
  ];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard way out is Escape (onCancel) and the close button.
    <dialog
      ref={ref}
      aria-label={he.a11y.mainNav}
      className="nav-drawer"
      data-closing={closing || undefined}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        // A click on the dimmed page (the dialog box itself, outside the panel) closes it.
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="nav-drawer-panel">
        <div className="flex h-16 shrink-0 items-center justify-between ps-5 pe-2.5">
          <Logo className="h-7 w-auto" />
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md"
            aria-label={he.a11y.closeMenu}
            onClick={() => close()}
          >
            <MenuGlyph open={morphed} />
          </button>
        </div>
        <nav aria-label={he.a11y.mainNav} className="flex flex-col px-5 pt-2">
          {items.map((a, i) => {
            const section = a.href.startsWith('/#') ? a.href.slice(2) : null;
            const style = { '--i': i } as React.CSSProperties;
            const label = (
              <>
                <span>{a.label}</span>
                <ArrowForward className="size-5 text-ink/30" aria-hidden />
              </>
            );
            const cls =
              'nav-drawer-item flex min-h-14 items-center justify-between border-b border-line text-[1.375rem] font-semibold';
            return section && onHome ? (
              <a
                key={a.href}
                href={a.href}
                style={style}
                className={cls}
                onClick={(e) => {
                  e.preventDefault();
                  close(section);
                }}
              >
                {label}
              </a>
            ) : section ? (
              <a key={a.href} href={a.href} style={style} className={cls}>
                {label}
              </a>
            ) : (
              <Link key={a.href} to={a.href} style={style} className={cls} onClick={() => close()}>
                {label}
              </Link>
            );
          })}
          {!isNativeApp() && (
            <button
              type="button"
              aria-haspopup="dialog"
              style={{ '--i': items.length } as React.CSSProperties}
              className="nav-drawer-item flex min-h-14 items-center justify-between border-b border-line text-start text-[1.375rem] font-semibold"
              onClick={() => close(MY_BOOKINGS)}
            >
              <span>{he.myBookings.navLink}</span>
              <ArrowForward className="size-5 text-ink/30" aria-hidden />
            </button>
          )}
        </nav>
        {!user && (
          <div
            className="nav-drawer-item mt-auto px-5 pt-6"
            style={{ '--i': items.length + 1 } as React.CSSProperties}
          >
            <LinkButton to="/register" size="lg" className="w-full" onClick={() => close()}>
              {he.nav.startFree}
            </LinkButton>
            <p className="mt-3 text-center text-[13px] text-muted">בלי כרטיס אשראי. בלי עמלות.</p>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Keep in step with --duration-drawer. */
const DRAWER_MS = 360;

export function SiteFooter() {
  const product = [
    { href: '/#how', label: he.nav.howItWorks },
    { href: '/#benefits', label: he.nav.benefits },
    { href: '/#faq', label: he.nav.faq },
    { href: `/b/${SAMPLE_SLUG}`, label: 'דוגמה · MILA' },
    { href: `/b/${BARBER_SAMPLE_SLUG}`, label: 'דוגמה · עידן טל' },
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
  const col = (title: string, items: { href: string; label: string }[], label: string, first?: ReactNode) => (
    <nav aria-label={label}>
      <p className="mb-2 text-[13px] font-bold tracking-wide text-white/70">{title}</p>
      <ul>
        {first}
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
    <footer className="bg-ink text-white" data-site-footer="">
      <Container className="grid grid-cols-2 gap-x-6 gap-y-9 py-12 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
          <Logo tone="dark" className="h-8 w-auto self-start" />
          <p className="max-w-[30ch] text-[15px] text-white/70">{he.footer.tagline}</p>
          <p className="max-w-[34ch] text-[13px] text-white/50">
            עמוד עסקי, קביעת תורים ויומן. בלי עמלות ובלי מנוי.
          </p>
        </div>
        {col('המוצר', product, 'המוצר')}
        {col(
          'חשבון וקשר',
          account,
          'חשבון ויצירת קשר',
          !isNativeApp() && (
            <li>
              <MyBookingsButton className={`${link} text-start`} />
            </li>
          ),
        )}
        {col('מידע משפטי', legal, he.a11y.legalNav)}
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-1 py-5 text-[13px] text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} 9line. כל הזכויות שמורות.</p>
          <p>נבנה בישראל, בעברית, מימין לשמאל.</p>
        </Container>
      </div>
      <BottomNavSpacer />
    </footer>
  );
}
