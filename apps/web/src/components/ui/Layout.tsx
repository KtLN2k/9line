import { he } from '@9line/shared/i18n';
import { type ReactNode, useEffect, useRef, useState } from 'react';

export function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1280px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

/** Latin text, URLs, phone numbers, emails and codes: isolated LTR inside RTL text. */
export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  );
}

export function Logo({
  tone = 'light',
  className = 'h-7 w-auto',
}: {
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span dir="ltr" className={`${className} font-black`}>
        9line
      </span>
    );
  // Always LTR, never mirrored.
  return (
    <img
      src={tone === 'dark' ? '/brand/9line-on-dark.svg' : '/brand/9line-on-light.svg'}
      onError={() => setFailed(true)}
      alt="9line"
      width={187}
      height={86}
      dir="ltr"
      className={className}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card ${className}`}>
      {children}
    </div>
  );
}

/** Fades content in once it scrolls into view. Content is visible without JS-observer support. */
export function Reveal({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'li';
}) {
  const ref = useRef<HTMLDivElement & HTMLLIElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      el?.classList.add('is-visible');
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${className}`}>
      {children}
    </Tag>
  );
}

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
