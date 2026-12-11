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
- Inside the app the web sign-in buttons for Google and Apple are hidden; the phone's own sign-in
  comes in stage 3. Connecting Google Calendar opens the website for now.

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

## Icons and splash screen

Sources are in `assets/` (drawn from the logo in `apps/web/public/favicon.svg`). After changing
them, run `pnpm --filter @9line/mobile assets` and commit the generated files.

## Links that open the app

Android App Links are declared in `android/app/src/main/AndroidManifest.xml` and verified by
`/.well-known/assetlinks.json`. For iOS Universal Links, once there is an Apple developer account,
add the Associated Domains capability in Xcode with `applinks:9line.co.il` and
`webcredentials:9line.co.il`; the server already serves the matching file.
