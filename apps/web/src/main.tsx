import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppLayout } from './routes/app/AppLayout';
import { AppOverview, AppSection } from './routes/app/AppPages';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './routes/auth/AuthPages';
import { BusinessPage } from './routes/BusinessPage';
import { Landing } from './routes/Landing';
import { AccessibilityPage, ContactPage, NotFoundPage, PrivacyPage, TermsPage } from './routes/StaticPages';

const appSections = [
  'calendar',
  'bookings',
  'services',
  'customers',
  'team',
  'availability',
  'page',
  'notifications',
  'settings',
];

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/b/:slug', element: <BusinessPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  { path: '/terms', element: <TermsPage /> },
  { path: '/accessibility', element: <AccessibilityPage /> },
  { path: '/contact', element: <ContactPage /> },
  {
    path: '/app',
    element: <AppLayout />,
    children: [
      { index: true, element: <AppOverview /> },
      ...appSections.map((p) => ({ path: p, element: <AppSection /> })),
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
