# 9line — Design system

Brand rules: [BRAND.md](BRAND.md). Tokens in code: `apps/web/src/styles/tokens.css` (mirrors
`assets/brand/tokens.css`). Wireframes: [WIREFRAMES.md](WIREFRAMES.md).

## Principles
1. **Business first.** On public pages the business's identity leads; 9line is a small footer mark.
2. **Editorial marketing, functional app.** Landing: big Hebrew type, generous whitespace, monochrome,
   one orange accent per view. App: light background, dense but calm, few dark surfaces, not everything is a card.
3. **One primary action per screen.** Orange is reserved for it (and the selected slot / active nav).
4. **Honest states.** Every screen defines loading (skeleton), empty, error (+retry), offline, success.

## Tokens
| Token | Value | Use |
|---|---|---|
| `--brand-accent` | `#FF7A32` | Primary CTA, selected slot, active nav, logo 9 and dot |
| `--brand-ink` | `#141414` | Text, dark surfaces, text on accent |
| `--brand-graphite` | `#333333` | Secondary dark surfaces |
| `--brand-muted` | `#666666` | Secondary text (5.7:1 on white) |
| `--brand-cloud` | `#F5F5F5` | App background |
| `--brand-border` | `#E5E5E5` | Dividers (decorative only — never the only boundary of an input) |
| `--brand-white` | `#FFFFFF` | Surfaces |
| `--status-success` | `#1F7A3D` | Confirmed/completed (+ icon + text) |
| `--status-danger` | `#B42318` | Canceled/errors (+ icon + text) |
| `--status-warning` | `#8A5A00` | No-show/attention (+ icon + text) |

Contrast (computed, WCAG relative luminance): ink on accent **7.1:1** ✔; white on accent **2.6:1** ✘ (never use);
muted on white **5.7:1** (5.3:1 on cloud) ✔; accent on ink **7.1:1** ✔ (orange text allowed on dark surfaces); accent on white **2.6:1** → accent is never used for text on white, only for
fills with ink text, borders ≥3:1 next to ink, or decorative marks. Input borders use `#8A8A8A` (3.4:1) to meet
non-text contrast.

Spacing: 4/8/12/16/24/32/48/64. Radius: controls 10px, app cards 12px, image cards 20px.
Type: Heebo 400/500/700/800 (self-hosted, OFL). Scale (px): 13/15/17/20/24/32/44/64/88 (marketing display only).
Line height 1.5 body, 1.05–1.15 display. Max marketing width 1280px; reading width ~68ch.
Icons: lucide-react, 20px app / 24px marketing, `aria-hidden` unless standalone (then `aria-label`).
Directional icons (chevrons, back arrows) use the `.icon-dir` class which mirrors in RTL; clock/phone do not.

## Motion
120ms (hover, press) / 240ms (step transitions, sheets). Opacity + ≤8px translate. `prefers-reduced-motion`
→ durations 0. Never delay input or the booking submit.

## RTL & i18n
`<html lang="he" dir="rtl">`. Logical properties only (`ms-*`, `me-*`, `ps-*`, `start-*`, `text-start`).
Latin/URL/phone/email/code wrapped in `<bdi dir="ltr">` (component `<Ltr>`). The logo is always LTR.
All UI strings live in `packages/shared/src/i18n/he.ts`; components never hard-code copy.
Formatting: `Intl` with `he-IL`, 24h clock, ₪, weeks start Sunday, business timezone (default Asia/Jerusalem).

## Accessibility (target WCAG 2.2 AA)
Skip link; landmarks; visible 3px focus ring (ink + accent offset); touch targets ≥44×44; real `<label>`s;
errors linked with `aria-describedby` and announced via `role="alert"`; modals/sheets trap and restore focus;
no horizontal scroll at 320px or at 200% zoom; colour never the only signal.

## Components (Stage 1 primitives)
`Button` (primary/secondary/ghost, loading state), `LinkButton`, `Logo` (light/dark), `Ltr`,
`Container`, `Section`, `Badge` (status with icon+text), `Skeleton`, `EmptyState`, `ErrorState`,
`AppShell` (right sidebar ≥1024 / collapsible 768–1023 / bottom nav <768 with safe-area).

## Imagery
No stock or third-party images are committed yet. Until licensed original photography exists, the landing
uses typographic composition and product mockups built from real components. Image pipeline (Stage 2):
upload → R2 → resized WebP/AVIF variants → `srcset`, explicit width/height, `loading="lazy"` below the fold,
Hebrew `alt` required on upload.

## Ads slot (Stage 6)
Single slot on the public business page, below services and business info, labeled "ממומן", visually distinct
from service rows (different surface, no orange, no price/time styling), never adjacent to the booking CTA,
never on booking steps or confirmation. Off by default; renders nothing (no gap) when disabled or no inventory.
