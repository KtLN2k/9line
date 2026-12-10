# ADR-0004: Phase 2A visual system

- Status: accepted (pending owner review in PR)
- Date: 2026-12-10

## Context
The owner supplied a Phase 2 reference design and palette (white / light gray / gray / black / orange,
roughly 70/20/10) and asked for a full redesign before functional work continues.

## Decision
- Palette tokens as in [DESIGN.md](../DESIGN.md): accent `#FF7A32`, hover `#F26522`, ink `#111111`,
  dark surface `#1A1A1A`, off-white `#F7F7F5`, border `#E9E9E7`. Secondary body text uses `#6B6B6B`
  instead of `#747474`, because `#747474` on `#F7F7F5` is 4.36:1 and fails WCAG AA for body text.
- Logo: heavy Heebo 900 wordmark with an orange `9` and no dot, outlined to SVG paths by a script so it renders
  identically without the font. The Stage 0 dotted logo files stay in `assets/brand/` for reference.
- Hero: photo slot plus original fallback. No stock photo was available to license from this environment,
  so nothing third-party is committed; the owner can add a licensed photo without code changes beyond one constant.
- Interaction primitives use native `<dialog>` (focus trap, Escape and focus restore for free).
- Screens whose backend is not built yet (auth, dashboard data) ship as final layouts with disabled controls
  and a visible note, never as working-looking fakes.

## Consequences
- All earlier UI strings that described Stage 1 placeholders were replaced; e2e tests were updated with them.
- Phase 2B wires the same screens to real APIs, so the visual diff there stays small.
