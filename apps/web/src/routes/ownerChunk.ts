/**
 * Everything only signed-in owners and the platform admin use, in one separately loaded file. Customers
 * opening a business page or the home page don't download it (src/lib/lazyRoute.ts).
 */
export { AdminPage } from './admin/AdminPage';
export { AppLayout } from './app/AppLayout';
export { CalendarPage } from './app/Calendar';
export { IntegrationsPage } from './app/Integrations';
export { BookingsPage, CustomersPage, NotificationsPage } from './app/Lists';
export { MyBusinessPage } from './app/MyBusiness';
export { OverviewPage } from './app/Overview';
export { ProductsPage } from './app/Products';
export { AvailabilityPage, PageEditorPage, ServicesPage, SettingsPage } from './app/Settings';
export { TeamPage } from './app/Team';
export { OnboardingPage } from './onboarding/Onboarding';
