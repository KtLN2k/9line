import './styles/index.css';
import './styles/premium.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration } from 'react-router';
import { OfflineBanner } from './components/OfflineBanner';
import { needsFreshLoad } from './lib/adsense';
import { ownerRoute } from './lib/lazyRoute';
import { useRouteManifest } from './lib/manifest';
import { hasMyBookingsDocument } from './lib/myBookings';
import { isNativeApp, loadSessionToken, setupNativeApp } from './lib/native';
import { listenForPushTaps } from './lib/push';
import { setupPwa } from './lib/pwa';
import { SessionProvider } from './lib/session';
import { ToastProvider } from './lib/toast';
import {
  AuthTabsPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './routes/auth/AuthPages';
import { BusinessPage } from './routes/BusinessPage';
import { Landing } from './routes/Landing';
import { ManagePage } from './routes/ManagePage';
import { MyBookingsPage } from './routes/MyBookingsPage';
import { FullPageSpinner, RequireAuth } from './routes/RequireAuth';
import { SearchPage } from './routes/Search';
import { AccessibilityPage, ContactPage, NotFoundPage, PrivacyPage, TermsPage } from './routes/StaticPages';

function Root() {
  useRouteManifest();
  return (
    <SessionProvider>
      <ToastProvider>
        <OfflineBanner />
        <Outlet />
        {/* New screens start at the top; going back returns to where you were. */}
        <ScrollRestoration getKey={(location) => location.pathname} />
      </ToastProvider>
    </SessionProvider>
  );
}

/**
 * A business page with Google ads runs under a looser security policy. Before any other page renders
 * (or its address appears), load it as a fresh document, so the ad script never sees it.
 */
function freshLoadGuard({ request }: { request: Request }) {
  const url = new URL(request.url);
  const myBookings = url.pathname.replace(/\/$/, '') === '/my';
  const privateDocument = hasMyBookingsDocument();
  const needsPrivateLoad = myBookings && !privateDocument && !isNativeApp();
  const leavesPrivateDocument = privateDocument && !myBookings && !url.pathname.startsWith('/m/');
  if (!needsPrivateLoad && !leavesPrivateDocument && !needsFreshLoad(url.pathname, url.search)) return null;
  window.location.assign(`${myBookings ? '/my' : url.pathname}${url.search}${url.hash}`);
  return new Promise<null>(() => {});
}

const router = createBrowserRouter([
  {
    element: <Root />,
    loader: freshLoadGuard,
    shouldRevalidate: () => true,
    // Owner screens load their own file first (src/lib/lazyRoute.ts): show a spinner, not a blank page.
    HydrateFallback: () =>
      /^\/(app|admin|onboarding)(\/|$)/.test(window.location.pathname) ? <FullPageSpinner /> : null,
    children: [
      { path: '/', element: <Landing /> },
      // One component for both tabs: it stays mounted while switching, so the tab indicator slides.
      {
        element: <AuthTabsPage />,
        children: [{ path: '/login' }, { path: '/register' }],
      },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/b/:slug', element: <BusinessPage /> },
      { path: '/m/:token', element: <ManagePage /> },
      { path: '/my', element: <MyBookingsPage /> },
      { path: '/search', element: <SearchPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/terms', element: <TermsPage /> },
      { path: '/accessibility', element: <AccessibilityPage /> },
      { path: '/contact', element: <ContactPage /> },
      {
        path: '/onboarding',
        element: (
          <RequireAuth>
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: ownerRoute('OnboardingPage') }],
      },
      {
        path: '/admin',
        element: (
          <RequireAuth admin>
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: ownerRoute('AdminPage') }],
      },
      {
        path: '/app',
        element: (
          <RequireAuth>
            <Outlet />
          </RequireAuth>
        ),
        children: [
          {
            lazy: ownerRoute('AppLayout'),
            children: [
              { index: true, lazy: ownerRoute('OverviewPage') },
              { path: 'business', lazy: ownerRoute('MyBusinessPage') },
              { path: 'calendar', lazy: ownerRoute('CalendarPage') },
              { path: 'bookings', lazy: ownerRoute('BookingsPage') },
              { path: 'customers', lazy: ownerRoute('CustomersPage') },
              { path: 'services', lazy: ownerRoute('ServicesPage') },
              { path: 'products', lazy: ownerRoute('ProductsPage') },
              { path: 'availability', lazy: ownerRoute('AvailabilityPage') },
              { path: 'team', lazy: ownerRoute('TeamPage') },
              { path: 'page', lazy: ownerRoute('PageEditorPage') },
              { path: 'notifications', lazy: ownerRoute('NotificationsPage') },
              { path: 'integrations', lazy: ownerRoute('IntegrationsPage') },
              { path: 'settings', lazy: ownerRoute('SettingsPage') },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
setupPwa();
// In the iOS/Android app, read the stored session token before the first API call.
void loadSessionToken()
  .catch(() => {})
  .then(() => {
    createRoot(root).render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );
    void setupNativeApp(router);
    void listenForPushTaps((path) => void router.navigate(path)).catch(() => {});
  });
