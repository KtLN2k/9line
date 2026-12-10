import { he } from '@9line/shared/i18n';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PhonePreview } from '../../components/landing/Previews';
import { Logo, SkipLink } from '../../components/ui';
import { useTitle } from '../../lib/useTitle';

/** Split auth layout: form on the start side, brand panel on the end side (≥1024px). */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useTitle(`${title} · 9line`);
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-white lg:grid-cols-2">
      <SkipLink />
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link to="/" aria-label={he.a11y.homeLink} className="self-start">
          <Logo className="h-9 w-auto" />
        </Link>
        <main id="main" className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center py-10">
          <h1 className="text-[2.25rem] leading-tight font-black tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-[17px] text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 border-t border-line pt-6 text-[15px]">{footer}</div>}
        </main>
      </div>
      <aside
        aria-hidden
        className="grain relative hidden overflow-hidden bg-surface-dark p-12 text-white lg:flex lg:flex-col lg:justify-between"
      >
        <span
          className="absolute -end-[4%] -bottom-[14%] select-none text-[30rem] leading-none font-black text-white/[0.04]"
          dir="ltr"
        >
          9
        </span>
        <div className="relative">
          <span className="block h-px w-16 bg-accent" />
          <p className="mt-6 text-[2.75rem] leading-[1.05] font-black tracking-tight">{he.auth.panelTitle}</p>
          <p className="mt-4 max-w-[30ch] text-[18px] text-white/70">{he.auth.panelBody}</p>
        </div>
        <PhonePreview className="relative self-end" />
      </aside>
    </div>
  );
}
