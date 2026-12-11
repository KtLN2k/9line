# ADR-0005: Server support for the iOS and Android apps

- Status: accepted (stage 1 of [APP-PLAN](../APP-PLAN.md))
- Date: 2026-12-11

## Context
The apps are the same SPA bundled with Capacitor, so their pages load from `capacitor://localhost` (iOS) or
`https://localhost` (Android) and call the API at `PUBLIC_ORIGIN` cross-origin. The web session is an HttpOnly
`SameSite=Lax` cookie and `csrfGuard` refuses foreign origins, so the app could neither sign in nor write.
Google also refuses its web sign-in inside app web views.

## Decision
- **App requests are told apart by Origin** (`worker/lib/native.ts`): exactly the two Capacitor origins.
  They get CORS answers **without** `Access-Control-Allow-Credentials`, and `loadSession` never reads the
  cookie for them. With no ambient credential on those requests, allowing the origins opens no CSRF path.
- **Bearer sessions:** login, register, password reset and app sign-in return `sessionToken` in the JSON
  body to app requests only, and set no cookie. The app keeps it in the Keychain / Keystore and sends
  `Authorization: Bearer`. Storage is unchanged: only the SHA-256 in `sessions`, same expiry and revocation.
  A Bearer header wins over a cookie on any request.
- **App sign-in** `POST /api/v1/auth/native/{google|apple}` (app origins only): the app shows the system
  sign-in screen and sends the one-time code. We redeem it at the provider's token endpoint over TLS, as in
  the web flow (ADR-0003), so the ID token needs no JWKS check. Google: the server auth code for our web
  client id, redeemed with the web redirect URI. Apple: `client_id` = `APPLE_BUNDLE_ID`, client secret
  signed for that id. Account resolution and linking rules are shared with the web flow.
- **Apple token revocation:** Web and iOS sign-in require a valid `TOKEN_ENCRYPTION_KEY`. A refresh token
  is sealed (AES-GCM) for each Apple account and client ID. Account deletion enqueues the ciphertext and
  client ID before deleting the account in the same batch. The Worker retries failed `/auth/revoke` calls
  from the cron and removes the queued token on success or after seven days.
- **Push devices:** `push_devices` table and `POST /auth/push-devices`, `/auth/push-devices/remove`.
  Sending comes in stage 4.
- **Deep links:** the Worker serves `/.well-known/apple-app-site-association` and `assetlinks.json` from
  `APPLE_TEAM_ID` + `APPLE_BUNDLE_ID` and `ANDROID_PACKAGE_NAME` + `ANDROID_CERT_SHA256`; 404 until set.
  Only owner-side paths open the app; `/b/*` and `/m/*` stay on the web because customers have no app.

## Not decided here
Apple sign-in on Android (Apple's web flow in a system browser tab) is left out: Android shows Google and email.
