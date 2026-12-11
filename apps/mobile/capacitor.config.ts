import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The 9line app for iOS and Android: the web build of apps/web, bundled inside the app (never
 * loaded from a live URL, see docs/APP-PLAN.md), talking to the API at VITE_SITE_ORIGIN
 * (https://9line.co.il unless set at build time).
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
  },
};

export default config;
