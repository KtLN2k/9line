import type { PublicBusiness } from '@9line/shared';

export type SocialKind = 'instagram' | 'facebook' | 'tiktok';
export const SOCIAL_KINDS: readonly SocialKind[] = ['instagram', 'facebook', 'tiktok'];

/** Handles are stored bare (see BusinessDetailsInput); the page always builds the link itself. */
export function socialHref(kind: SocialKind, handle: string): string {
  const h = encodeURIComponent(handle);
  if (kind === 'instagram') return `https://www.instagram.com/${h}/`;
  if (kind === 'facebook') return `https://www.facebook.com/${h}`;
  return `https://www.tiktok.com/@${h}`;
}

export function socialHandles(b: PublicBusiness): { kind: SocialKind; handle: string }[] {
  return SOCIAL_KINDS.flatMap((kind) => {
    const handle = b[kind];
    return handle ? [{ kind, handle }] : [];
  });
}

/** Simple line glyphs drawn for 9line (not the networks' logo files), sized like lucide icons. */
export function SocialGlyph({ kind, className = 'size-5' }: { kind: SocialKind; className?: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };
  if (kind === 'instagram')
    return (
      <svg aria-hidden="true" {...common}>
        <rect x="3" y="3" width="18" height="18" rx="5.5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  if (kind === 'facebook')
    return (
      <svg aria-hidden="true" {...common}>
        <path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.5V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H9v3h2.5V21" />
      </svg>
    );
  return (
    <svg aria-hidden="true" {...common}>
      <path d="M14 3v11.2a3.8 3.8 0 1 1-3.8-3.8" />
      <path d="M14 3c.4 2.6 2.2 4.4 5 4.7" />
    </svg>
  );
}

/**
 * WhatsApp, drawn in the same line style as the glyphs above: a speech bubble with its tail at
 * the bottom and a handset inside, so it reads as WhatsApp without copying the logo file.
 */
export function WhatsAppGlyph({ className = 'size-5' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path
        d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        fill="currentColor"
        d="M9.1 7.5c.4 0 .6.2.8.5l.6 1.4c.1.3 0 .6-.2.8l-.5.5c.5 1.1 1.4 2 2.5 2.5l.5-.5c.2-.2.5-.3.8-.2l1.4.6c.3.2.5.4.5.8v.6c0 .9-.8 1.6-1.7 1.5-3.4-.4-6.1-3.1-6.5-6.5-.1-.9.6-1.7 1.5-1.7z"
      />
    </svg>
  );
}
