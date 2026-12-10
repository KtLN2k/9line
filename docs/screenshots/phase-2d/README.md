# Phase 2D screenshots

All taken from local test data (no real customers, no external services).

- `journey/` — the full new-owner journey from `e2e/journey.spec.ts` (`JOURNEY_SHOTS=<dir>`):
  `d-*` desktop 1440×900, `m-*` mobile 390. Sign-up → onboarding → publish and share → page
  design → a customer booking → booking detail → reschedule → calendar → notifications.
- `edge-cases/` — the public page under owner content that stresses the layout, from
  `e2e/edge-cases.spec.ts` at 320, 390 and 1440: `wide` (very long name, 1600×280 logo,
  2400×500 cover, portrait/square/panorama photos), `round` (tall logo shown round, gold accent,
  Frank Ruhl Libre), `bare` (long name, no photos, no logo).
- `emails/email-6-rescheduled.png` — the reschedule email with the old time now labelled
  "המועד הקודם". The other seven templates are unchanged from `../phase-2c/`.
