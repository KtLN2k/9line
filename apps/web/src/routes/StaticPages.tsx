import { he } from '@9line/shared/i18n';
import { AlertTriangle, CalendarDays, CircleHelp, FileText, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { Container, SkipLink } from '../components/ui';
import { useTitle } from '../lib/useTitle';
import { ContactForm } from './ContactForm';
import { accessibility, type LegalSection, privacy, terms } from './legalContent';
import { formatUpdatedOn, legalPagesFinal, OPERATOR } from './legalOperator';

const textLink = 'font-bold text-accent-ink underline underline-offset-4';

function Page({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  useTitle(`${title} · 9line`);
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main" className="bg-paper">
        <div className="border-b border-line bg-white">
          <Container className="py-10 sm:py-16 lg:py-19">
            <Link to="/" className={textLink}>
              {he.auth.backHome}
            </Link>
            <h1 className="mt-4 text-[2.4rem] font-black leading-tight tracking-tight sm:text-6xl">
              {title}
            </h1>
            {intro && (
              <p className="mt-4 max-w-[62ch] text-[17px] leading-relaxed text-muted sm:text-xl">{intro}</p>
            )}
          </Container>
        </div>
        <Container className="py-7 sm:py-12">{children}</Container>
      </main>
      <SiteFooter />
    </>
  );
}

function LegalPage({
  title,
  intro,
  sections,
  topic,
}: {
  title: string;
  intro: string;
  sections: readonly LegalSection[];
  topic: 'privacy' | 'accessibility' | 'technical';
}) {
  return (
    <Page title={title} intro={intro}>
      {legalPagesFinal() ? null : (
        <p
          role="note"
          className="mb-6 flex items-start gap-3 rounded-2xl border border-line bg-white p-4 text-sm leading-relaxed text-muted"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden />
          {he.legal.draftNotice}
        </p>
      )}
      {OPERATOR.updatedOn && (
        <p className="mb-6 text-sm text-muted">{he.legal.updatedOn(formatUpdatedOn(OPERATOR.updatedOn))}</p>
      )}
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="תוכן העמוד"
          className="rounded-2xl border border-line bg-white p-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-auto"
        >
          <p className="mb-2 flex items-center gap-2 font-extrabold">
            <FileText className="size-4 text-accent-ink" aria-hidden /> תוכן העמוד
          </p>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-lg px-2 py-2 text-sm leading-snug text-ink hover:bg-paper hover:underline"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article className="min-w-0 divide-y divide-line rounded-2xl border border-line bg-white px-5 shadow-card sm:px-8 lg:px-10">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-24 py-6 sm:py-8">
              <h2 className="text-[1.3rem] font-extrabold leading-snug sm:text-2xl">{section.title}</h2>
              <div className="mt-3 max-w-[83ch] space-y-3 text-[16px] leading-[1.85] text-ink/85 [overflow-wrap:anywhere]">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
          <div className="flex flex-wrap gap-x-5 gap-y-3 py-6">
            <Link to={`/contact?topic=${topic}`} className={textLink}>
              פנייה לצוות 9line
            </Link>
            {topic !== 'privacy' && (
              <Link to="/privacy" className={textLink}>
                {he.legal.privacyTitle}
              </Link>
            )}
            {topic !== 'technical' && (
              <Link to="/terms" className={textLink}>
                {he.legal.termsTitle}
              </Link>
            )}
            {topic !== 'accessibility' && (
              <Link to="/accessibility" className={textLink}>
                {he.legal.accessibilityTitle}
              </Link>
            )}
          </div>
        </article>
      </div>
    </Page>
  );
}

export function TermsPage() {
  return (
    <LegalPage
      title={he.legal.termsTitle}
      intro="איך קובעים תור, למי פונים כשהתוכניות משתנות ומה באחריות העסק, הלקוח ו־9line."
      sections={terms}
      topic="technical"
    />
  );
}

export function PrivacyPage() {
  return (
    <LegalPage
      title={he.legal.privacyTitle}
      intro="איך פרטי החשבון והתור משמשים להפעלת השירות, מי מקבל אותם ואיך אפשר לפנות בנוגע למידע."
      sections={privacy}
      topic="privacy"
    />
  );
}

export function AccessibilityPage() {
  return (
    <LegalPage
      title={he.legal.accessibilityTitle}
      intro="התאמות נגישות במערכת, מה כבר נבדק ואיך לדווח על קושי או לבקש התאמה."
      sections={accessibility}
      topic="accessibility"
    />
  );
}

export function ContactPage() {
  return (
    <Page
      title={he.legal.contactTitle}
      intro="נתקלתם בבעיה בקביעת תור או בניהול העסק? בחרו את נושא הפנייה כדי שנוכל לבדוק אותה."
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-8">
        <ContactForm />
        <aside aria-label="למי כדאי לפנות" className="grid min-w-0 gap-4">
          <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
            <CalendarDays className="mb-3 size-6 text-accent-ink" aria-hidden />
            <h2 className="text-lg font-extrabold">שינוי תור, איחור או תשלום</h2>
            <p className="mt-2 leading-relaxed text-muted">
              השתמשו בקישור לניהול התור, אם קיבלתם אותו. לבירור, שינוי, מחיר או החזר פנו לעסק באמצעות פרטי
              הקשר בעמוד שלו.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
            <CircleHelp className="mb-3 size-6 text-accent-ink" aria-hidden />
            <h2 className="text-lg font-extrabold">תקלה או בעיה ב־9line</h2>
            <p className="mt-2 leading-relaxed text-muted">
              הטופס מגיע לתמיכת 9line. ציינו באיזה עמוד נתקלתם בבעיה ומה ניסיתם לעשות.
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
            <ShieldCheck className="mb-3 size-6 text-accent-ink" aria-hidden />
            <h2 className="text-lg font-extrabold">פרטיות ונגישות</h2>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
              <Link to="/privacy" className={textLink}>
                {he.legal.privacyTitle}
              </Link>
              <Link to="/accessibility" className={textLink}>
                {he.legal.accessibilityTitle}
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </Page>
  );
}

export function NotFoundPage() {
  return (
    <Page title={he.notFound.title} intro={he.notFound.body}>
      <Link to="/" className={textLink}>
        {he.auth.backHome}
      </Link>
    </Page>
  );
}
