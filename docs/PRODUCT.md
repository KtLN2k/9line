# 9line — Product definition

Source of truth for the full brief: [CLAUDE-MASTER-PROMPT.md](CLAUDE-MASTER-PROMPT.md). This file is the
condensed, decision-oriented version the team works from.

## Promise
- **For business owners** (barbers, nails, brows, cosmetics, grooming, fitness trainers, small service
  businesses): open a branded booking page, define services and hours, share one link. Free: no
  subscription, no booking quota, no per-booking fee, no credit card.
- **For customers**: book in a minute or less, no phone call, no app install, no account required.
- **Funding**: a single, clearly labeled ("ממומן"), category-contextual ad slot on the *public business
  page only*. Never in management screens, login, customer-detail entry or booking confirmation.
  Off by default; no ad provider is enabled before approval and privacy work are complete. We make no
  revenue promises anywhere in the product.

## V1 goal
A real pilot with 10–20 businesses. We measure: repeat usage by owners, page-visit → booking conversion,
incidents, operating cost per business, ad impressions (only once ads are approved).

## Users & roles
| Role | Scope |
|---|---|
| `super_admin` | Platform operations. Separate surface (`/admin`). No default PII access. |
| `business_owner` | Full control of businesses where they hold an owner membership. |
| `staff` | Limited: own calendar/availability, bookings assigned to them. |
| `customer` | Optional. Booking never requires an account. |

A user may belong to many businesses (memberships). The server derives tenant scope from the session +
membership, never from a client-supplied `business_id`.

## Core flows (V1)
1. Register / log in (Google OAuth, email magic link). Apple only once credentials exist — no fake button.
2. Onboarding with incremental save: details → slug → images (skippable) → first service → hours → preview → publish.
3. Public page `/b/:slug` (published only; drafts 404 publicly).
4. Booking `/b/:slug/book`: service → staff (or "any available") → date/time → details + consent → summary → single submit → success only after server commit (confirmation number, ICS, Google Calendar link, secure manage link).
5. Manage booking `/booking/:token`: view, reschedule (atomic), cancel — within the business's window.
6. Owner app `/app/*`: today, calendar, bookings, services, customers, team, availability, page editor, settings.
7. Admin `/admin`: businesses, moderation, suspension, metrics, campaigns, feature flags, kill switch.

## Out of scope for V1
Payments, invoices, marketplace, native apps, loyalty, AI features, multi-branch, complex marketing,
paid WhatsApp/SMS automation. Mobile = responsive web + PWA. A manual "share via WhatsApp" link is allowed.

## Booking rules (product level)
- Auto-confirm when the slot is free, unless the owner turns on manual approval in Settings. Then a booking becomes a request (`booking_requests`) that holds the time until the owner approves or declines it from the home screen, the customer withdraws it, or it expires (24 hours, or 30 minutes before the start, whichever comes first). Approving turns it into an ordinary confirmed booking on the same manage link. The `bookings` table never holds a `pending` status.
- Statuses: `confirmed`, `canceled`, `completed`, `no_show`. Every transition is written to `booking_events`.
- Slot taken between view and submit → HTTP 409, explain, keep the customer's details, pick another time.
- Reschedule never releases the old slot before the new one is secured.
- Never confirm offline. Never show a booking as made unless the server committed it.

## Honesty rules (apply to every screen)
- No fake reviews, ratings, customer counts, testimonials, revenue claims or success numbers.
- Revenue in the dashboard = *estimated value of completed services*, not money collected.
- Demo data is visibly marked "דמו" and exists only in dev/preview seeds.
- Legal pages are drafts until a qualified Israeli legal review; they say so.
- No disabled button without a label explaining why; no mock that pretends to be a real action.

## Assumptions (to confirm with Ben)
- **Brand accent is orange `#FF7A32`** (per `docs/BRAND.md`, committed as the official brand). An earlier
  brief draft used lime `#B8F34A`; it is a single token (`--brand-accent`) if that needs to change.
- Primary domain, trademark and email sender domain are not yet decided/verified.
- Customer contact channel default: phone required, email optional (owner-configurable later).
- Default cancellation window: 24h before start (owner-configurable).
- Default slot interval 15 min, min lead time 60 min, booking horizon 60 days.
