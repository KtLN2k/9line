/**
 * Business page theme: an accent colour, a Hebrew font and a logo style. 9line's own brand
 * (logo, product UI) never changes; the theme only applies inside a business's public page.
 *
 * Colours are checked for contrast automatically:
 * - Text on an accent-coloured button uses near-black or white, whichever reads better (≥ 4.5:1 is
 *   always reachable: black or white meets it for any colour).
 * - Icons, borders and accent text on white need ≥ 3:1 (WCAG 1.4.11); light accents get a darker
 *   "ink" variant for those uses, while fills keep the chosen colour.
 */
import { z } from 'zod';

export const FONT_KEYS = [
  'ibm-plex-sans-hebrew',
  'heebo',
  'rubik',
  'assistant',
  'noto-sans-hebrew',
  'alef',
  'frank-ruhl-libre',
] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const FONTS: Record<FontKey, { label: string; family: string; style: string }> = {
  'ibm-plex-sans-hebrew': {
    label: 'IBM Plex Sans Hebrew',
    family: '"IBM Plex Sans Hebrew"',
    style: 'חד ומדויק',
  },
  heebo: { label: 'Heebo', family: '"Heebo"', style: 'נקי ומודרני' },
  rubik: { label: 'Rubik', family: '"Rubik"', style: 'עגול וידידותי' },
  assistant: { label: 'Assistant', family: '"Assistant"', style: 'קליל ואוורירי' },
  'noto-sans-hebrew': { label: 'Noto Sans Hebrew', family: '"Noto Sans Hebrew"', style: 'קלאסי וקריא' },
  alef: { label: 'Alef', family: '"Alef"', style: 'פשוט וגיאומטרי' },
  'frank-ruhl-libre': { label: 'Frank Ruhl Libre', family: '"Frank Ruhl Libre"', style: 'סריף אלגנטי' },
};

/** 9line's own typeface: always bundled; a business page without a chosen font uses it. */
export const DEFAULT_FONT = 'ibm-plex-sans-hebrew' satisfies FontKey;

export const LOGO_STYLES = ['auto', 'horizontal', 'round', 'text'] as const;
export type LogoStyle = (typeof LOGO_STYLES)[number];

export const HEX_COLOR = /^#[0-9a-f]{6}$/;

export const PageTheme = z.object({
  /** null = the 9line accent (BRAND_ACCENT). */
  accent: z.string().trim().toLowerCase().regex(HEX_COLOR).nullable().default(null),
  /** null = the 9line font (DEFAULT_FONT). */
  font: z.enum(FONT_KEYS).nullable().default(null),
  logoStyle: z.enum(LOGO_STYLES).default('auto'),
  gradientEnd: z.string().trim().toLowerCase().regex(HEX_COLOR).nullable().optional(),
});
export type PageTheme = z.infer<typeof PageTheme>;
export const DEFAULT_THEME: PageTheme = { accent: null, font: null, logoStyle: 'auto' };

/** Curated accents that work on white with dark or light text. The first one is the default brand accent. */
export const ACCENT_PALETTE: { hex: string; name: string }[] = [
  { hex: '#4c51e6', name: 'אינדיגו 9line' },
  { hex: '#23777c', name: 'טורקיז' },
  { hex: '#ff701f', name: 'כתום' },
  { hex: '#111111', name: 'שחור' },
  { hex: '#c4532d', name: 'טרקוטה' },
  { hex: '#d48a9a', name: 'ורוד פודרה' },
  { hex: '#b0285c', name: 'פטל' },
  { hex: '#8a6d3b', name: 'קרמל' },
  { hex: '#d8a31a', name: 'חרדל' },
  { hex: '#5f7233', name: 'זית' },
  { hex: '#1f5f4a', name: 'ירוק בקבוק' },
  { hex: '#3a86c8', name: 'תכלת' },
  { hex: '#1e3a5f', name: 'כחול לילה' },
  { hex: '#5b3a6b', name: 'חציל' },
];
export const BRAND_ACCENT = '#4c51e6';

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function channel(v: number) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

const INK = '#111111';
const WHITE = '#ffffff';

export interface AccentTheme {
  accent: string;
  /** Hover/pressed fill. */
  accentHover: string;
  /** Very light tint for selected backgrounds. */
  accentSoft: string;
  /** Text and icons placed on the accent fill. */
  onAccent: string;
  /** Accent for icons, borders and text on white: the accent itself, or darkened to reach 3:1. */
  accentInk: string;
  /** Contrast of onAccent on the accent fill. */
  textContrast: number;
  /** Contrast of the chosen accent on white, before any darkening. */
  surfaceContrast: number;
  /** True when accentInk had to be darkened for icons and text on white. */
  adjusted: boolean;
}

export function accentTheme(hex: string): AccentTheme {
  const accent = hex.toLowerCase();
  const onInk = contrast(accent, INK);
  const onWhite = contrast(accent, WHITE);
  // Near-black or white, whichever reads better; pure black covers the mid-tones where neither
  // reaches 4.5:1 (black or white always does).
  let onAccent = onInk >= onWhite ? INK : WHITE;
  if (Math.max(onInk, onWhite) < 4.5) onAccent = contrast(accent, '#000000') >= onWhite ? '#000000' : WHITE;
  const surfaceContrast = onWhite;
  let accentInk = accent;
  let step = 0;
  while (contrast(accentInk, WHITE) < 4.5 && step < 20) {
    step += 1;
    accentInk = mix(accent, INK, step * 0.05);
  }
  const dark = luminance(accent) < 0.08;
  return {
    accent,
    accentHover: dark ? mix(accent, WHITE, 0.15) : mix(accent, INK, 0.1),
    accentSoft: mix(accent, WHITE, 0.88),
    onAccent,
    accentInk,
    textContrast: contrast(accent, onAccent),
    surfaceContrast,
    adjusted: accentInk !== accent,
  };
}

/** CSS custom properties for a business page container; empty for the default brand look. */
export function themeCssVars(
  theme: Pick<PageTheme, 'accent' | 'font' | 'gradientEnd'>,
): Record<string, string> {
  const vars: Record<string, string> = {};
  if (theme.accent && theme.accent !== BRAND_ACCENT) {
    const t = accentTheme(theme.accent);
    vars['--color-accent'] = t.accent;
    vars['--color-accent-hover'] = t.accentHover;
    vars['--color-accent-soft'] = t.accentSoft;
    vars['--color-on-accent'] = t.onAccent;
    vars['--color-accent-ink'] = t.accentInk;
    // Filled buttons take the business colour with whichever text reads on it.
    vars['--color-cta'] = t.accent;
    vars['--color-cta-hover'] = t.accentHover;
    vars['--color-on-cta'] = t.onAccent;
  }
  if (theme.gradientEnd) {
    const start = theme.accent ?? BRAND_ACCENT;
    vars['--biz-theme-gradient'] = `linear-gradient(125deg, ${start}, ${theme.gradientEnd})`;
    vars['--biz-hero-tint'] =
      `linear-gradient(115deg, transparent 30%, color-mix(in srgb, ${start} 10%, transparent), color-mix(in srgb, ${theme.gradientEnd} 10%, transparent))`;
    vars['--biz-profile-surface'] =
      `linear-gradient(125deg, color-mix(in srgb, ${start} 16%, white), color-mix(in srgb, ${theme.gradientEnd} 16%, white) 55%, white)`;
  }
  if (theme.font && theme.font !== DEFAULT_FONT) {
    vars['--font-sans'] =
      `${FONTS[theme.font].family}, ${FONTS[DEFAULT_FONT].family}, ui-sans-serif, system-ui, sans-serif`;
  }
  return vars;
}

/** Stored theme JSON → a valid theme; anything unreadable falls back to the defaults. */
export function parseTheme(json: string | null | undefined): PageTheme {
  if (!json) return { ...DEFAULT_THEME };
  try {
    const r = PageTheme.safeParse(JSON.parse(json));
    return r.success ? r.data : { ...DEFAULT_THEME };
  } catch {
    return { ...DEFAULT_THEME };
  }
}

/** Gallery photos shown on a public page (cover and logo are separate). */
export const GALLERY_LIMIT = 5;

/** Page editor draft / publish body: the look and the gallery photos shown, in display order. */
export const PageDesignInput = z.object({
  theme: PageTheme,
  gallery: z.array(z.string().min(1).max(64)).max(GALLERY_LIMIT),
});
export type PageDesignInput = z.infer<typeof PageDesignInput>;
