# Setting up integrations (Google, Apple, email, SMS)

Every external service in 9line is **off until it is configured**. Without its settings, a feature
is hidden or shows "דורש הגדרה" in the UI. It is never shown as working when it is not.

All values below are **Worker secrets**. Set them in the Cloudflare dashboard (Workers & Pages → the
Worker → Settings → Variables and Secrets → *Add* → type **Secret**). Do the same per environment:
`9line-preview` for preview, `9line` for production. Never put them in `wrangler.jsonc`, in Git or in
a pull request. For local development, copy `apps/web/.dev.vars.example` to `apps/web/.dev.vars`
(gitignored).

`PUBLIC_ORIGIN` below is the environment's public address, set in `wrangler.jsonc` → `vars`:

| Environment | PUBLIC_ORIGIN |
|---|---|
| preview | `https://9line-preview.versus-magazine.workers.dev` |
| production | `https://9line.co.il` (setup steps: `docs/PRODUCTION.md`) |
| local | `http://localhost:5173` (dev server) |

---

## 1. Token encryption key (Google Calendar, and manage links in customer emails)

| Secret | Value |
|---|---|
| `TOKEN_ENCRYPTION_KEY` | 32 random bytes, base64. Generate with `openssl rand -base64 32` |

- It encrypts Google Calendar access and refresh tokens at rest (AES-256-GCM). Each token is bound
  to its database row.
- It also lets customer emails carry the "manage my booking" link (change, cancel, add to calendar).
  The link's token is derived from this key with HKDF + HMAC and a random per-booking row id; the
  database stores only its SHA-256, and nothing secret is queued for sending. A retried email
  re-derives the identical link. Without the key, the link is shown only on the confirmation
  screen and the emails say so.
- Use a different key per environment. **Rotating the key** invalidates the email links of existing
  bookings (the links on confirmation screens keep working); customers can still contact the
  business.
- **Do not rotate it casually.** Tokens sealed with the old key can no longer be read, and every
  connected business would have to reconnect its calendar (the screen shows "צריך לחבר מחדש").

## 2. Google: sign-in and Calendar sync

One OAuth client serves both. They are separate flows with separate scopes. Sign-in asks only for
`openid email profile`. Connecting a calendar asks for calendar scopes, and only when an owner
presses "חיבור ליומן Google".
Google can verify Gmail and managed Workspace addresses for 9line. A new account created with a
third-party email address must verify it during onboarding. If a 9line account already exists at
that address, use its existing sign-in method.

### Google Cloud Console

1. **Project:** create one (e.g. `9line`) at <https://console.cloud.google.com/>.
2. **APIs & Services → Library:** enable **Google Calendar API**.
3. **OAuth consent screen** (Google Auth Platform → Branding / Audience / Data access):
   - User type: **External**. App name: `9line`. Support email: yours.
   - App logo: the 9line logo (optional; adding it triggers brand verification).
   - App domain: home page `PUBLIC_ORIGIN`; privacy policy `PUBLIC_ORIGIN/privacy`; terms
     `PUBLIC_ORIGIN/terms`.
   - Authorized domains: the production domain (and `workers.dev` only if you test on preview).
   - Scopes (Data access):
     - `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (sign-in)
     - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`: list calendars to choose from
     - `https://www.googleapis.com/auth/calendar.events`: create, update and delete booking events
     - `https://www.googleapis.com/auth/calendar.app.created`: create a dedicated "· 9line" calendar
   - The calendar scopes are **sensitive**. While the app is in *Testing*, only listed test users
     can connect (and refresh tokens expire after 7 days). For everyone, submit the app for
     **verification** (Google reviews the privacy policy and a short screen recording of the flow).
4. **Credentials → Create credentials → OAuth client ID:**
   - Application type: **Web application**.
   - Authorized JavaScript origins: `PUBLIC_ORIGIN` (one per environment).
   - **Authorized redirect URIs** (both, per environment):
     - `PUBLIC_ORIGIN/api/v1/auth/oauth/google/callback` (sign-in)
     - `PUBLIC_ORIGIN/api/v1/integrations/google/callback` (calendar)
     - Production: `https://9line.co.il/api/v1/auth/oauth/google/callback` and
       `https://9line.co.il/api/v1/integrations/google/callback`
     - Local: `http://localhost:5173/api/v1/auth/oauth/google/callback` and
       `http://localhost:5173/api/v1/integrations/google/callback`

| Secret | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | the client ID (`….apps.googleusercontent.com`) |
| `GOOGLE_CLIENT_SECRET` | the client secret |

Google Calendar sync needs **all three**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`TOKEN_ENCRYPTION_KEY`.

### How sync behaves (what to expect)

- An owner connects, then chooses a calendar or creates a dedicated one. The connection shows as
  "מחובר" only after that.
- 9line is the source of truth. New, rescheduled and canceled bookings are queued in the outbox in
  the same database write and sent to Google right away. The **cron** (`*/15 * * * *`, set in
  `wrangler.jsonc` for production only; preview has no schedule) retries failures with backoff: 2, 4, 8, 16 minutes, then the job is
  marked dead.
- Event ids are derived from booking ids, so retries never create duplicates. Editing an event in
  Google does not change the booking.
- If the owner revokes access in their Google account, the screen shows "שגיאת סנכרון" with a
  reconnect button. Reconnecting the same account keeps the chosen calendar and catches up.
- Disconnecting revokes the token at Google. Events already created stay in the calendar.
- Each event's description has a link to that booking in 9line (`/app/bookings?booking=<id>`),
  so the owner can open it from the calendar app on their phone.
- A canceled booking is deleted by its event id even if 9line never saw Google's answer when the
  event was created (a lost response). Google answering 404/410 counts as already deleted.
- **Resync** (choosing a calendar, reconnecting, or "סנכרון עכשיו") walks every booking that needs
  a write in pages of 25, one outbox job per page, soonest first. Bookings already in sync are
  skipped, so a business with years of history still syncs its upcoming appointments first. A
  temporary Google failure retries that page from the booking that failed. Throughput is bounded
  by the cron (every 15 minutes) plus the jobs that run right after each booking change; a large
  first sync therefore completes over a few cron runs rather than all at once.

## 3. Apple: Sign in with Apple

In the Apple Developer account (paid membership required), at <https://developer.apple.com/account/resources>:

1. **Identifiers → App IDs:** an App ID (e.g. `com.9line.app`) with **Sign in with Apple** enabled.
2. **Identifiers → Services IDs:** a Services ID (e.g. `com.9line.web`). This is the client ID.
   Enable **Sign in with Apple** → Configure:
   - Primary App ID: the App ID above.
   - Domains and subdomains: the host of `PUBLIC_ORIGIN`, without `https://`.
   - **Return URLs:** `PUBLIC_ORIGIN/api/v1/auth/oauth/apple/callback`.
     - Apple requires HTTPS and a real domain, so localhost will not work. Test on preview.
3. **Keys:** create a key with **Sign in with Apple** (linked to the App ID). Download the `.p8` file
   (only once) and note the **Key ID**.
4. Your **Team ID** is shown at the top right of the developer account.

| Secret | Value |
|---|---|
| `APPLE_CLIENT_ID` | the Services ID, e.g. `com.9line.web` |
| `APPLE_TEAM_ID` | 10-character Team ID |
| `APPLE_KEY_ID` | 10-character Key ID |
| `APPLE_PRIVATE_KEY` | the full contents of the `.p8` file, including `-----BEGIN PRIVATE KEY-----` lines |

Notes:
- Apple sends the name only on the very first sign-in, and 9line stores it then.
- People may choose "Hide My Email". They then get a private-relay address, and 9line treats it as
  their email.
  - To email those addresses, register your sending domain in Apple's **Private Email Relay
    Service** (Services → Sign in with Apple for Email Communication). Without that, relay addresses
    will not receive 9line emails.
- The Apple callback is a cross-site form POST by design. It is protected by single-use state and a
  nonce, not by the Origin check.

### Account linking rules (Google and Apple)

- A provider account is linked to one 9line user (`auth_accounts`). Signing in again reuses it.
- **Existing email address:**
  - If an account with the same email exists and the provider says the email is verified, the
    provider is linked to that account. No duplicate is created.
  - If that existing account had **never verified** its email, its password and sessions are
    removed at linking. This stops someone who pre-registered another person's address. The owner
    can set a password again with "שכחתי סיסמה".
  - If the provider does not vouch for the email, nothing is linked
    ("כתובת האימייל אצל הספק לא מאומתת").
- After sign-in the person returns to the page they started from (`returnTo`, same-site paths only).

## 4. Apple Calendar (and any calendar app): subscription feed

No external setup. Each business creates its own private link at **חיבורים → יומן Apple**:

- `PUBLIC_ORIGIN/api/v1/feeds/<token>.ics` (also offered as `webcal://`).
- Only a hash of the token is stored. The link is shown once, and "קישור חדש" or "ביטול הקישור" stops
  the old one immediately.
- It is read-only. Apple refreshes subscriptions on its own schedule, typically every 15 minutes to
  an hour, so changes are not instant.
- Times use `TZID=Asia/Jerusalem` with Israel's daylight-saving rules, so events keep their
  wall-clock time across the switch.
- Canceled bookings drop out of the feed on the next refresh.
- The screen shows it as "מחובר" only after a calendar app has actually fetched the link.

## 5. Email (Resend)

1. Create an account at <https://resend.com> → **Domains → Add domain**. Use a subdomain you own,
   e.g. `mail.your-domain`.
2. Add the DNS records Resend shows at your DNS host (Cloudflare DNS → the zone → Records):
   - **SPF**: `TXT` on `send.mail.your-domain` (value from Resend), plus the `MX` record Resend lists
     for bounces.
   - **DKIM**: `TXT` `resend._domainkey.mail.your-domain` (value from Resend).
   - **DMARC** (recommended): `TXT` `_dmarc.your-domain` → `v=DMARC1; p=none; rua=mailto:you@your-domain`.
   - In Cloudflare, set these records to **DNS only** (grey cloud), not proxied.
3. Wait for Resend to mark the domain **Verified**.
4. **API Keys → Create:** permission *Sending access*, restricted to that domain.

| Secret | Value |
|---|---|
| `RESEND_API_KEY` | `re_…` |
| `EMAIL_FROM` | e.g. `9line <no-reply@mail.your-domain>`. Must be on the verified domain |

What is sent (all Hebrew, right-to-left, in 9line's colours, with a plain-text part and no
tracking pixels or remote images):

| Email | Sent | Path |
|---|---|---|
| Welcome | after registration (email or Google/Apple) | outbox (retried) |
| Email verification | registration, "send again" | immediate (one retry); the link token is never stored |
| Password reset | "שכחתי סיסמה" | immediate (one retry); the link token is never stored |
| Booking confirmation (customer) | new booking, when the customer gave an email | outbox |
| Reminder (customer) | 2, 12 or 24 hours before, per business setting; withdrawn if canceled or moved | outbox via cron |
| Reschedule (customer) | booking moved | outbox |
| Cancellation (customer) | booking canceled | outbox |
| New booking / canceled / moved (owner) | each change, per the owner's notification settings | outbox |

Reliability:
- Every queue row has a unique dedupe key, and every send carries Resend's `Idempotency-Key`. A
  retry, or a Worker that stopped mid-send, never delivers twice.
- Provider errors (429 or 5xx) are retried with backoff, up to 5 attempts, then the row is marked
  `dead`.
- A rejection (4xx, e.g. an unverified sender) is not retried, and the admin screen shows the counts.
- Customer emails use the business's public contact email as **Reply-To**, so replies reach the
  business.

## 5a. The iOS and Android apps

Needed only once the apps exist (docs/APP-PLAN.md). Server side is ready since stage 1 (ADR-0005).

- **Sign in with Apple in the iOS app:** in Apple Developer, enable *Sign in with Apple* on the app's App ID
  (the bundle id) and group it with the web Services ID under the same primary App ID. Then
  `wrangler secret put APPLE_BUNDLE_ID` with the bundle id. The existing Apple key is reused.
- **Google in the apps:** in Google Cloud, create an *iOS* OAuth client (bundle id) and an *Android* OAuth
  client (package name + SHA-1 of the signing certificate). The apps ask for a server auth code for the
  existing **web** client id, so the Worker needs no new Google secret.
- **Universal Links / App Links:** set `APPLE_BUNDLE_ID` (with `APPLE_TEAM_ID`), and
  `ANDROID_PACKAGE_NAME` + `ANDROID_CERT_SHA256` (from Play Console → App integrity → App signing).
  Check `https://9line.co.il/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`.
- **Apple sign-in on the web and iOS** requires a valid `TOKEN_ENCRYPTION_KEY` (section 1). The Worker stores
  an encrypted token for each Apple client ID. Deletion queues each token for revocation in the same database
  batch as account removal. The existing cron retries failed revocations for up to seven days. It then
  deletes any remaining encrypted token and logs the number of expired jobs. A legacy Apple user who signed in
  before tokens were stored needs to sign in again to populate the grant, or remove 9line from their Apple Account manually.
- **Phone notifications to owners** (new booking, cancellation, reschedule): the Worker sends them itself.
  `APNS_KEY_ID` + `APNS_PRIVATE_KEY` (with `APPLE_TEAM_ID` and `APPLE_BUNDLE_ID`) for iPhone, and
  `FCM_SERVICE_ACCOUNT` for Android. Each platform stays off until its secrets are set. Step by step:
  [apps/mobile/README.md](../apps/mobile/README.md#phone-notifications). No migration; it uses the
  `push_devices` table from `0008`.

## 5a1. Saved bookings and calendar alerts

Customers can find saved bookings at `/my`, or recover a booking using their phone number and confirmation
code. The corresponding manage links live in an HttpOnly cookie. The list API requires a view key
issued only to the isolated, top-level `/my` document. Ad-supported pages cannot read that key.
Browser storage holds only start times for the shortcut back to the list.

Customers can add the appointment to their calendar from the confirmation or manage page.
The calendar app handles its notifications.

## 5b. Google AdSense (ads on the website's business pages and home page)

Google ads appear **only** on two kinds of website page, each in one labelled "ממומן" slot and only
when no house ad fills it: the public business pages (`/b/{slug}`), after the services list, and the
home page (`/`), before the FAQ. Each has its own placement switch. Never on management screens,
sign-in, the booking flow or its confirmation, the booking manage link, the demo pages, or inside the
iOS/Android app. Everything stays off until all three switches below are on, so merging changes
nothing on the live site.

What you do in AdSense (adsense.google.com), once the site is on its real domain:

1. **Add the site** (`9line.co.il`) and paste the verification snippet nowhere: choose the
   **ads.txt** verification. The Worker serves `/ads.txt` by itself once `ADSENSE_CLIENT` is set.
2. Wait for the site to be **approved** (Google reviews the site; it can take days to weeks).
3. **Ads → By ad unit → Display ads**: create one responsive unit (e.g. "Business page"). Copy its
   slot id, the number in `data-ad-slot`. Optionally a second unit ("Home page") to see the two
   pages' earnings apart; without it the home page uses the first unit.
4. **Ads → By site → Auto ads: keep OFF.** Auto ads would place ads anywhere on the page, including
   over the booking bar. 9line places its one unit itself.
5. **Privacy & messaging → European regulations**: create and publish a consent message with
   Google's certified CMP. Required for visitors from the EEA, the UK and Switzerland.
6. Optional: **Blocking controls** to block categories you don't want next to a barber's page.

Then in Cloudflare (dashboard → Worker → Settings → Variables and Secrets, per environment):

| Variable | Value |
|---|---|
| `ADSENSE_CLIENT` | your publisher id, `ca-pub-` and 16 digits |
| `ADSENSE_SLOT_BUSINESS` | the ad unit's slot id from step 3 |
| `ADSENSE_SLOT_LANDING` | optional: the home-page unit's slot id |

These are public ids, not secrets; either a variable or a secret works. Finally, in the 9line
admin → Ads: turn on **"פרסומות Google (AdSense)"** and the placements you want: **"עמוד עסק — אחרי
השירותים"** and/or **"עמוד הבית של האתר — לפני השאלות הנפוצות"**.
Turning the first switch off is the kill switch: the next page load has no Google script.
The home-page spot shows Google ads only (no house ads), and while it is off the home page sends no ad request at all.

How it is kept to those pages: a business page or the home page is served with its own security
policy (nonce-based, as Google requires) only while all three switches for that page are on; every
other page keeps the strict policy. The home page goes through the Worker for this (`"/"` in
`run_worker_first`); with its ads off it is the static page, unchanged. If a visitor moves from an ad
page to any other page (sign-in, the dashboard, the sample business), that page loads fresh, so the
ad script never runs there. The privacy policy (`/privacy`, "עוגיות") describes Google's ad
cookies; have it reviewed before you switch ads on.

## 5c. SMS codes for "התורים שלי" (Twilio Verify)

The only SMS 9line sends: a one-time code, so a customer without an account can see every booking
made with their phone number on `/my` ("מציאת תור" → "שליחת קוד"). Nothing else goes by SMS.
Without the three secrets the page shows only the older lookup by phone and confirmation code.

1. In the Twilio Console, upgrade the account from trial (a trial account texts only numbers you
   verified yourself). Each SMS to Israel is charged by Twilio, plus a Verify fee per code.
2. **Verify → Services → Create new.** Friendly name `9line` (it appears in the SMS). Channel: SMS.
   Keep the default code length of 6 digits and the Verify default SMS template.
   The Worker requests Hebrew explicitly with `Locale=he` for each code.
   [Twilio's supported languages](https://www.twilio.com/docs/verify/supported-languages)
   vary by template, so verify Hebrew support before switching templates.
3. **Verify → Settings → Geo permissions:** allow Israel and turn off countries you don't need. Leave
   Fraud Guard on.
4. Copy the service SID (`VA…`) from the service page, and the Account SID (`AC…`) and Auth Token from
   the Console home page.

| Secret | Value |
|---|---|
| `TWILIO_ACCOUNT_SID` | `AC…` |
| `TWILIO_AUTH_TOKEN` | the account's Auth Token |
| `TWILIO_VERIFY_SERVICE_SID` | `VA…` |

Use the connection check under Admin → System health. It fetches the Verify service
with a GET and checks that it belongs to the configured account. It sends no SMS.
A successful check confirms access to the service. Receiving a code on a consenting
test phone is a separate end-to-end test.

- Only an Israeli mobile number with at least one confirmed appointment that has
  not ended can trigger a paid SMS, across all businesses. Demo bookings, deleted
  contacts, unapproved requests and canceled, completed or missed appointments
  do not qualify. The same neutral reply covers missing and ineligible numbers.
- Existing limits are 5 requests per hour per network, 3 per hour and 6 per day
  per number, and 500 sends per day in total. Checks are limited to 20 per hour
  per network and 10 per hour per number. There is no automatic resend.
- After verification, the private list can still include recent history and pending
  requests whose link can be recovered with the original TOKEN_ENCRYPTION_KEY.
  A customer with only a pending request should keep the link from the request screen.
- Worker logs under `twilio_verify_failed` contain the operation, HTTP status or
  failure category and numeric provider error code when available. Never log the raw
  provider message, phone, verification code or credentials.

## 6. Cloudflare (summary)

| Item | Where | Status |
|---|---|---|
| D1 migrations `0003_customization_calendars.sql` | `wrangler d1 migrations apply 9line-preview-db --env preview --remote` (run by the owner) | **new in Phase 2C, must be applied**. Phase 2D adds no migration. |
| Cron trigger `*/15 * * * *` | `wrangler.jsonc` → `env.<name>.triggers` | configured for preview and production (emails, reminders and calendar retries depend on it) |
| Secrets above | dashboard → Worker → Settings → Variables and Secrets | set per environment |
| `PUBLIC_ORIGIN` | `wrangler.jsonc` → `vars` | production is `https://9line.co.il` with a dedicated D1 binding (`docs/PRODUCTION.md`) |

Nothing in this repository creates Cloudflare resources or deploys by itself.
