import { he } from '@9line/shared/i18n';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PhonePreview } from '../../components/landing/Previews';
import { Logo, SkipLink, Slashed } from '../../components/ui';
import { useTitle } from '../../lib/useTitle';

/**
 * Auth screens. On a phone they read like an app screen: a back button and the logo in a slim top
 * bar, a strong title, the form, and the "other way in" pinned to the bottom, all inside the safe
 * areas. From 1024px the form sits beside a dark brand panel instead.
 */
export function AuthLayout({
  title,
  heading,
  subtitle,
  back = { to: '/', label: he.auth.backHome },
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
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <SkipLink />
      <div className="auth-column flex min-h-dvh flex-col">
        <header className="grid h-14 shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center lg:h-20 lg:grid-cols-[1fr_auto]">
          <Link
            to={back.to}
            aria-label={back.label}
            className="press -ms-1.5 inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors duration-[var(--duration-hover)] hover:bg-ink/6 lg:ms-0 lg:size-auto lg:justify-self-start lg:gap-2 lg:rounded-[var(--radius-control)] lg:px-2 lg:py-1.5 lg:text-[15px] lg:font-medium lg:text-muted lg:hover:bg-transparent lg:hover:text-ink"
          >
            <ArrowRight className="size-6 lg:size-[18px]" aria-hidden />
            <span className="hidden lg:inline">{back.label}</span>
          </Link>
          <Link
            to="/"
            aria-label={he.a11y.homeLink}
            className="justify-self-center lg:order-first lg:justify-self-start"
          >
            <Logo className="h-7 w-auto lg:h-8" />
          </Link>
        </header>
        <main
          id="main"
          className="auth-enter mx-auto flex w-full max-w-[25rem] flex-1 flex-col pt-7 sm:pt-12 lg:justify-center lg:pt-0 lg:pb-10"
        >
          <h1 className="text-[2.125rem] leading-[1.08] font-bold tracking-[-0.02em] sm:text-[2.5rem]">
            {heading ?? title}
          </h1>
          {subtitle && (
            <p className="mt-3 text-[16px] leading-relaxed text-muted sm:text-[17px]">{subtitle}</p>
          )}
          <div className="mt-8">{children}</div>
          {footer && (
            <div className="mt-auto pt-10 pb-6 text-center text-[15px] text-muted lg:mt-10 lg:border-t lg:border-line lg:pt-6 lg:pb-0">
              {footer}
            </div>
          )}
        </main>
      </div>
      <aside
        aria-hidden
        className="grain relative hidden overflow-hidden bg-surface-dark p-12 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between xl:p-16"
      >
        <span
          className="absolute -end-[4%] -bottom-[14%] select-none text-[30rem] leading-none font-black text-white/[0.04]"
          dir="ltr"
        >
          9
        </span>
        <div className="relative">
          <p className="text-[2.75rem] leading-[1.05] font-bold tracking-[-0.02em] text-balance xl:text-[3.25rem]">
            <Slashed text={he.auth.panelTitle} />
          </p>
          <p className="mt-4 max-w-[30ch] text-[18px] text-white/70">{he.auth.panelBody}</p>
        </div>
        <PhonePreview className="relative self-end" />
      </aside>
    </div>
  );
}
