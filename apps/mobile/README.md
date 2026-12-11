# 9line for iOS and Android

The owner app: the same React build as the website (`apps/web`), bundled inside a Capacitor shell.
The plan, store rules and open decisions are in [docs/APP-PLAN.md](../../docs/APP-PLAN.md); the
server side (Bearer sessions, CORS for the app, `.well-known` files) is
[ADR-0005](../../docs/adr/0005-native-app-clients.md).

## How it fits together

- The app's files come from `apps/web/dist/client`. Nothing loads from a live URL.
- The page runs at `capacitor://localhost` (iOS) or `https://localhost` (Android). The API, public
  business pages and shared links use `VITE_SITE_ORIGIN`. Local and GitHub test builds default to
  `https://9line-preview.versus-magazine.workers.dev`. Set the origin at build time or in a manual
  workflow run when the app should use another server.
- `apps/web/src/lib/native.ts` holds everything that only runs in the app: the stored session
  token (iOS Keychain or Android Keystore-backed encryption), opening other sites in the browser sheet, the Android back button, deep links, the
  status bar and the splash screen. In a browser it does nothing, and its plugins are not loaded.
- Google and Apple sign-in use the phone's own screens (`@capgo/capacitor-social-login`), never the
  web redirects. The phone returns a one-time code, `POST /api/v1/auth/native/{google|apple}`
  redeems it on the server, and the app keeps the session token it gets back. See the next section.
  Connecting Google Calendar opens the website for now.

## Build

Needs Node 24 (the Capacitor CLI requires it), plus:

- Android: JDK 21 and the Android SDK (Android Studio installs both).
- iOS: a Mac with Xcode. Simulator builds need no Apple account; a phone or TestFlight build does.

```sh
pnpm install
pnpm --filter @9line/mobile sync          # builds apps/web and copies it into both projects
cd apps/mobile/android && ./gradlew assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
pnpm --filter @9line/mobile exec cap open ios        # on a Mac: opens Xcode
```

GitHub Actions builds both on every push that touches the app (`.github/workflows/mobile.yml`): a
debug APK you can download from the run's artifacts, and an unsigned iOS simulator build.

## Google and Apple sign-in

Which buttons the app shows (`apps/web/src/lib/nativeAuth.ts`):

- **Android:** Google, once the server has Google configured. Apple is not offered on Android.
- **iOS:** Apple, once the server has `APPLE_BUNDLE_ID` as well. Google appears beside it only when
  Apple is there too (App Store rule 4.8) and the app was built with `VITE_GOOGLE_IOS_CLIENT_ID`.
- A provider that isn't set up is simply not shown. Email and password always work.

Google runs in "offline" mode: the phone asks Google for a code issued to the **web** client
(`GOOGLE_CLIENT_ID`), and only the server can redeem it with its secret. The app gets that web
client id from `GET /auth/providers`, so Android needs nothing at build time. Android's
`MainActivity` hands Google's answer back to the plugin, which offline mode requires. Facebook and
X are switched off in `capacitor.config.ts`, so their SDKs (and the advertising-ID permission the
Facebook SDK adds) are not in the build.

### Settings only the account owner can make

All in the same Google Cloud project as the website's sign-in, and in the Apple account that will
publish the app. None of these ids are secrets.

1. **Google, Android:** create an OAuth client of type Android with package name
   `il.co.nineline.app` and the SHA-1 of the signing key. Add one client per key: the debug key of
   the machine that builds test APKs, then the Play upload key, and the "App signing key" SHA-1
   that Play Console shows once the app is uploaded. Without the matching SHA-1, Google answers
   "Developer console is not set up correctly" (code 28444).
   GitHub-hosted runners can generate a different debug key on every build. For a downloaded
   GitHub APK, use the SHA-1 shown in that run's summary or in the artifact's
   `signing-certificate.txt`. For repeat testing, build locally with the same debug key.
2. **Google, iOS:** create an OAuth client of type iOS with bundle id `il.co.nineline.app`. Its
   client id goes into the build twice:
   - `VITE_GOOGLE_IOS_CLIENT_ID=<id>.apps.googleusercontent.com` when building `apps/web`;
   - the Xcode build setting `GOOGLE_IOS_URL_SCHEME=com.googleusercontent.apps.<id>` (the same id
     reversed). The default is a harmless placeholder.

   For GitHub builds, save the id as the repository **variable** `GOOGLE_IOS_CLIENT_ID`; the
   workflow sets both.
3. **Google, consent screen:** while it is in Testing mode, add every Google account that will
   test the app under Audience, Test users.
4. **Apple:** in Certificates, Identifiers & Profiles, create the App ID `il.co.nineline.app` with
   the Sign in with Apple capability (the project already carries the entitlement), and add
   `APPLE_BUNDLE_ID=il.co.nineline.app` to the Worker's settings. The server's existing Apple
   settings (team id, key id, private key, `APPLE_CLIENT_ID`, `TOKEN_ENCRYPTION_KEY`) are reused.
   In Xcode, pick the team under Signing & Capabilities.

Not yet checked on a phone: Google offline mode on Android sends the code with the website's
callback address as `redirect_uri`, as Google documents for apps that also have a website. If
Google rejects it, the server should send an empty `redirect_uri` for Android codes.

## Phone notifications

Owners get a notification on their phone for a new booking, a cancellation or a new time, unless
they made the change themselves. Tapping it opens the booking. In the app, the dashboard offers to
turn them on once, and Settings has a switch; the phone's own permission prompt only appears after
that tap. Signing out stops notifications to that phone.

The Worker sends them itself, with no extra service in between (`apps/web/worker/lib/push.ts`):

- **iPhone:** straight to Apple's push service (APNs) with a `.p8` key. Apps installed from Xcode
  get "sandbox" tokens and TestFlight or App Store installs get production ones; the server tries
  both.
- **Android:** Firebase Cloud Messaging (HTTP v1). The Firebase project is used only for this: no
  Analytics or other Firebase products are added. Sending is free of charge.

A platform whose keys are not set is skipped: nothing is sent and bookings work as before. A phone
that uninstalled the app is removed when Apple or Google reports it gone.

### Settings only the account owner can make

**Firebase (Android):**

1. In the [Firebase console](https://console.firebase.google.com/), create a project (Google
   Analytics can stay off). It can be the Google Cloud project that already holds the sign-in
   clients.
2. Add an Android app with package name `il.co.nineline.app` and download `google-services.json`.
   For GitHub builds, save its whole content as the repository **secret**
   `ANDROID_GOOGLE_SERVICES_JSON`. For local builds, put the file in `apps/mobile/android/app/`
   (it is git-ignored). Without it the APK still builds, and the app simply doesn't offer
   notifications on Android.
3. Make a key that can only send notifications: in Google Cloud, IAM, Service accounts, create a
   service account with the role **Firebase Cloud Messaging API Admin**, then Keys, Add key, JSON.
   (The console's own "Generate new private key" also works, but that account can do much more.)
   Store the file's content as the Worker secret `FCM_SERVICE_ACCOUNT`
   (`wrangler secret put FCM_SERVICE_ACCOUNT --env preview`, paste the JSON).
   Check that **Firebase Cloud Messaging API (V1)** is enabled under Project settings, Cloud
   Messaging.

**Apple (iPhone):**

4. In Certificates, Identifiers & Profiles, turn on **Push Notifications** for the App ID
   `il.co.nineline.app` (the project already carries the entitlement).
5. Under Keys, create a key with **Apple Push Notifications service (APNs)**. Download the `.p8`
   (Apple offers it only once) and set the Worker secrets `APNS_KEY_ID` (the key's 10-character id)
   and `APNS_PRIVATE_KEY` (the whole file). The existing `APPLE_TEAM_ID` and `APPLE_BUNDLE_ID` are
   reused.
6. In Xcode, pick the team under Signing & Capabilities and run the app on an iPhone (a simulator
   cannot receive notifications).

**To test:** sign in to the app as an owner, turn notifications on, then book from another device
on the business's public page.

Not yet checked against the real services: whether Cloudflare Workers reach Apple's push service
(Apple requires HTTP/2). If iPhone notifications fail with a connection error in the Worker logs
while Android works, the fallback is to send iPhone notifications through Firebase as well: upload
the same `.p8` key in Firebase, Cloud Messaging, Apple app configuration, and add Firebase
Messaging to the iOS app.

## Icons and splash screen

Sources are in `assets/` (drawn from the logo in `apps/web/public/favicon.svg`). After changing
them, run `pnpm --filter @9line/mobile assets` and commit the generated files.

## Links that open the app

Android App Links are declared in `android/app/src/main/AndroidManifest.xml` and verified by
`/.well-known/assetlinks.json`. For iOS Universal Links, once there is an Apple developer account,
add the Associated Domains capability in Xcode with `applinks:9line.co.il` and
`webcredentials:9line.co.il`; the server already serves the matching file.
