import { he } from '@9line/shared/i18n';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo, SkipLink } from '../../components/ui';
import { ArrowBack } from '../../components/ui/DirIcons';
import { useTitle } from '../../lib/useTitle';

export type AuthPhoto = 'barber' | 'nails';

/**
 * Each photo with the crop that keeps the face and working hands in frame: a tall crop beside the
 * form on a computer, a short wide strip above it on a phone.
 */
const PHOTOS: Record<AuthPhoto, { tall: string; wide: string; tallPos: string; widePos: string }> = {
  barber: {
    tall: '/images/hero/barber-wide.webp',
    wide: '/images/hero/barber-mobile.webp',
    tallPos: '27% center',
    widePos: '40% 14%',
  },
  nails: {
    tall: '/images/hero/nail-artist.webp',
    wide: '/images/hero/nail-artist.webp',
    tallPos: '31% center',
    widePos: '36% 62%',
  },
};

function PhotoStack({ photo, variant }: { photo: AuthPhoto; variant: 'tall' | 'wide' }) {
  return (
    <>
      {(Object.keys(PHOTOS) as AuthPhoto[]).map((key) => {
        const p = PHOTOS[key];
        return (
          <img
            key={key}
            src={variant === 'tall' ? p.tall : p.wide}
            alt=""
            decoding="async"
            // The other photo is fetched only once the page has settled, so it is ready for the switch.
            loading={key === photo ? 'eager' : 'lazy'}
            data-active={key === photo || undefined}
            className="auth-photo absolute inset-0 size-full object-cover"
            style={{ objectPosition: variant === 'tall' ? p.tallPos : p.widePos }}
          />
        );
      })}
    </>
  );
}

/**
 * The frame every auth screen shares. On a computer: one wide rounded frame, the form on a white
 * panel on the right and a tall photo on the left. On a phone it reads like an app's sign-in screen:
 * back and logo, a short wide photo, then the form in normal page flow, so the on-screen keyboard
 * scrolls the focused field and the submit button into view.
 */
export function AuthFrame({
  photo,
  back = { to: '/', label: he.auth.backHome },
  children,
}: {
  photo: AuthPhoto;
  back?: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="auth-page min-h-dvh bg-paper lg:flex lg:items-center lg:justify-center lg:p-6 xl:p-10">
      <SkipLink />
      <div className="auth-frame flex min-h-dvh flex-col bg-white lg:grid lg:h-[min(56rem,calc(100dvh-3rem))] lg:min-h-[38rem] lg:w-full lg:max-w-[76rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:rounded-[2rem] lg:p-3 lg:shadow-[0_30px_80px_-40px_rgb(21_25_54/0.45)]">
        <div className="auth-column flex min-w-0 flex-col lg:overflow-y-auto lg:px-10 xl:px-16">
          <header className="grid h-14 shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center lg:h-20 lg:grid-cols-[1fr_auto]">
            <Link
              to={back.to}
              aria-label={back.label}
              className="press -ms-1.5 inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors duration-[var(--duration-hover)] hover:bg-ink/6 lg:order-last lg:ms-0 lg:size-auto lg:gap-2 lg:rounded-[var(--radius-control)] lg:px-2 lg:py-1.5 lg:text-[15px] lg:font-medium lg:text-muted lg:hover:bg-transparent lg:hover:text-ink"
            >
              <ArrowBack className="size-6 lg:size-[18px]" aria-hidden />
              <span className="hidden lg:inline">{back.label}</span>
            </Link>
            <Link to="/" aria-label={he.a11y.homeLink} className="justify-self-center lg:justify-self-start">
              <Logo className="h-7 w-auto lg:h-8" />
            </Link>
          </header>
          <div
            aria-hidden
            className="auth-strip relative mt-1 overflow-hidden rounded-2xl bg-surface-dark lg:hidden"
          >
            <PhotoStack photo={photo} variant="wide" />
          </div>
          <main
            id="main"
            className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col pt-6 pb-6 lg:pt-4 lg:pb-8"
          >
            {children}
          </main>
        </div>
        <aside
          aria-hidden
          className="relative hidden overflow-hidden rounded-[1.5rem] bg-surface-dark lg:block"
        >
          <PhotoStack photo={photo} variant="tall" />
          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-surface-dark/80 to-transparent" />
          <p className="absolute inset-x-8 bottom-8 max-w-[24ch] text-[1.75rem] leading-[1.15] font-bold text-white text-balance">
            {he.auth.panelTitle}
          </p>
        </aside>
      </div>
    </div>
  );
}

/** A single auth screen without tabs (reset password, verify email). */
export function AuthLayout({
  title,
  heading,
  subtitle,
  back,
  children,
  footer,
}: {
  /** The document title. */
  title: string;
  /** The on-screen headline, when it differs from the document title. */
  heading?: string;
  subtitle?: string;
  back?: { to: string; label: string };
  children: ReactNode;
  footer?: ReactNode;
}) {
  useTitle(`${title} · 9line`);
  return (
    <AuthFrame photo="barber" back={back}>
      <div className="auth-enter flex flex-1 flex-col">
        <h1 className="text-[2rem] leading-[1.1] font-bold tracking-[-0.02em] sm:text-[2.25rem]">
          {heading ?? title}
        </h1>
        {subtitle && <p className="mt-2 text-[16px] leading-relaxed text-muted">{subtitle}</p>}
        <div className="mt-7">{children}</div>
        {footer && (
          <div className="mt-auto pt-10 text-center text-[15px] text-muted lg:mt-10 lg:border-t lg:border-line lg:pt-6">
            {footer}
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
