import { he } from '@9line/shared/i18n';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router';
import { SiteFooter, SiteHeader, SkipLink } from '../components/SiteChrome';
import { Container, LinkButton } from '../components/ui';
import { useTitle } from '../lib/useTitle';

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  useTitle(`${title} · 9line`);
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main">
        <Container className="max-w-3xl py-12 sm:py-20">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
          <div className="mt-8 space-y-4 text-[17px] text-graphite">{children}</div>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}

/** Login / register are not active until Stage 2. No fake sign-in buttons. */
export function AuthPlaceholder({ mode }: { mode: 'login' | 'register' }) {
  return (
    <Page title={mode === 'login' ? he.auth.loginTitle : he.auth.registerTitle}>
      <div className="rounded-[var(--radius-card)] border-2 border-ink p-6">
        <h2 className="text-xl font-bold text-ink">{he.auth.notOpenYet}</h2>
        <p className="mt-2">{he.auth.notOpenYetBody}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <LinkButton to="/b/demo-barber">{he.landing.heroSecondary}</LinkButton>
          <LinkButton to="/" variant="secondary">
            {he.auth.backHome}
          </LinkButton>
        </div>
      </div>
    </Page>
  );
}

function DraftNotice() {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-[var(--radius-card)] bg-cloud p-4 text-[15px] text-ink"
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      {he.legal.draftNotice}
    </p>
  );
}

export function PrivacyPage() {
  return (
    <Page title={he.legal.privacyTitle}>
      <DraftNotice />
      <h2 className="text-2xl font-bold text-ink">עקרונות</h2>
      <ul className="list-disc space-y-2 ps-6">
        <li>אנחנו אוספים רק את המידע שנדרש כדי לקבוע ולנהל תור.</li>
        <li>פרטי לקוחות של עסק נגישים לאותו עסק בלבד.</li>
        <li>לא מוכרים מידע אישי ולא מעבירים מידע אישי למפרסמים.</li>
        <li>פרסום, כשיופעל, יוצג לפי תחום העסק בלבד — לא לפי מידע אישי.</li>
        <li>אפשר לבקש עיון, ייצוא או מחיקה של מידע.</li>
      </ul>
    </Page>
  );
}

export function TermsPage() {
  return (
    <Page title={he.legal.termsTitle}>
      <DraftNotice />
      <p>השירות חינמי לבעלי עסקים וללקוחות. מחיר השירות עצמו משולם ישירות לעסק, מחוץ ל־9line.</p>
    </Page>
  );
}

export function AccessibilityPage() {
  return (
    <Page title={he.legal.accessibilityTitle}>
      <DraftNotice />
      <p>
        אנחנו בונים את 9line לפי תקן WCAG 2.2 ברמה AA כיעד: ניווט מלא במקלדת, תמיכה בקוראי מסך, ניגודיות
        צבעים, והתאמה למסכים קטנים ולהגדלה. השירות עדיין בפיתוח ולא עבר בדיקת נגישות מלאה.
      </p>
    </Page>
  );
}

export function ContactPage() {
  return (
    <Page title={he.legal.contactTitle}>
      <p>פרטי יצירת הקשר יפורסמו לפני פתיחת הפיילוט.</p>
    </Page>
  );
}

export function NotFoundPage() {
  return (
    <Page title={he.notFound.title}>
      <p>{he.notFound.body}</p>
      <Link to="/" className="inline-block font-bold text-ink underline underline-offset-4">
        {he.auth.backHome}
      </Link>
    </Page>
  );
}
