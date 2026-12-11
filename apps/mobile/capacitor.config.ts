import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The 9line app for iOS and Android: the web build of apps/web, bundled inside the app (never
 * loaded from a live URL, see docs/APP-PLAN.md), talking to the API at VITE_SITE_ORIGIN
 * (the Preview Worker unless set at build time).
 *
 * The page's own origin is capacitor://localhost on iOS and https://localhost on Android; the
 * server accepts exactly those two (apps/web/worker/lib/native.ts). Do not change the schemes or
 * hostname without changing the server.
 */
const config: CapacitorConfig = {
  appId: 'il.co.nineline.app',
  appName: '9line',
  webDir: '../web/dist/client',
  backgroundColor: '#f3f5fd',
  plugins: {
    SplashScreen: {
      launchShowDuration: 400,
      launchAutoHide: true,
      backgroundColor: '#f3f5fd',
      showSpinner: false,
    },
    // Native Google and Apple sign-in (stage 3). Facebook and X are left out of the build, so their
    // SDKs and the advertising-ID permission the Facebook SDK adds never ship. Apple is used on iOS only.
    SocialLogin: {
      providers: { google: true, apple: true, facebook: false, twitter: false },
      logLevel: 1,
    },
    // Phone notifications (stage 4). While the app is open, a new booking still shows as a banner.
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'banner', 'list'],
    },
  },
};

export default config;
