import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration } from 'react-router';
import { OfflineBanner } from './components/OfflineBanner';
import { needsFreshLoad } from './lib/adsense';
import { useRouteManifest } from './lib/manifest';
import { loadSessionToken, setupNativeApp } from './lib/native';
import { listenForPushTaps } from './lib/push';
import { setupPwa } from './lib/pwa';
import { SessionProvider } from './lib/session';
import { ToastProvider } from './lib/toast';
import { AdminPage } from './routes/admin/AdminPage';
import { AppLayout } from './routes/app/AppLayout';
import { CalendarPage } from './routes/app/Calendar';
import { IntegrationsPage } from './routes/app/Integrations';
import { BookingsPage, CustomersPage, NotificationsPage } from './routes/app/Lists';
import { MyBusinessPage } from './routes/app/MyBusiness';
import { OverviewPage } from './routes/app/Overview';
import { AvailabilityPage, PageEditorPage, ServicesPage, SettingsPage } from './routes/app/Settings';
import { TeamPage } from './routes/app/Team';
import {
  AuthTabsPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './routes/auth/AuthPages';
import { BusinessPage } from './routes/BusinessPage';
import { Landing } from './routes/Landing';
import { ManagePage } from './routes/ManagePage';
import { OnboardingPage } from './routes/onboarding/Onboarding';
import { RequireAuth } from './routes/RequireAuth';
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
  if (!needsFreshLoad(url.pathname, url.search)) return null;
  window.location.assign(`${url.pathname}${url.search}${url.hash}`);
  return new Promise<null>(() => {});
}

const router = createBrowserRouter([
  {
    element: <Root />,
    loader: freshLoadGuard,
    shouldRevalidate: () => true,
    HydrateFallback: () => null,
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
      { path: '/search', element: <SearchPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/terms', element: <TermsPage /> },
      { path: '/accessibility', element: <AccessibilityPage /> },
      { path: '/contact', element: <ContactPage /> },
      {
        path: '/onboarding',
        element: (
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        ),
      },
      {
        path: '/admin',
        element: (
          <RequireAuth admin>
            <AdminPage />
          </RequireAuth>
        ),
      },
      {
        path: '/app',
        element: (
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <OverviewPage /> },
          { path: 'business', element: <MyBusinessPage /> },
          { path: 'calendar', element: <CalendarPage /> },
          { path: 'bookings', element: <BookingsPage /> },
          { path: 'customers', element: <CustomersPage /> },
          { path: 'services', element: <ServicesPage /> },
          { path: 'availability', element: <AvailabilityPage /> },
          { path: 'team', element: <TeamPage /> },
          { path: 'page', element: <PageEditorPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'integrations', element: <IntegrationsPage /> },
          { path: 'settings', element: <SettingsPage /> },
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
