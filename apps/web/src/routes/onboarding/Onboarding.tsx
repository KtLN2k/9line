import { BusinessDetailsInput, baseCategory, fieldErrors, type PageTheme } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  CalendarOff,
  Check,
  Droplet,
  Dumbbell,
  Eye,
  Hand,
  MailWarning,
  Package,
  Scissors,
  Sparkles,
  Store,
  UsersRound,
  Wind,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ProfileAvatar } from '../../components/business/BusinessView';
import { Button, ErrorState, Field, FormError, Input, LinkButton, Logo, SkipLink } from '../../components/ui';
import { api } from '../../lib/api';
import { setCurrentBusiness, useCurrentBusiness, useSession } from '../../lib/session';
import { categoryName, useTaxonomy } from '../../lib/taxonomy';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusinessLoader } from '../app/BusinessContext';
import { CalendarPrompt } from '../app/CalendarPrompt';
import { DetailsForm, ExceptionsEditor, HoursEditor, ServicesEditor, WHATSAPP_HINT } from '../app/editors';
import { describeFailure, fieldMessage } from '../app/kit';
import { ProductsEditor } from '../app/Products';
import { PublishPanel, ShareLink } from '../app/publish';
import { TeamEditor } from '../app/Team';
import { FullPageSpinner } from '../RequireAuth';
import { DesignStep } from './DesignStep';
import { Fold, NextButton, StepMenu, WizardBar, WizardBarSlot, WizardProgress } from './WizardKit';

const t = he.onboarding;
const STEPS = t.steps;

/** Each step's question, with the words that matter in the accent colour. */
function StepHeading({ step, published }: { step: number; published: boolean }) {
  const a = (text: string) => <span className="text-accent-ink">{text}</span>;
  switch (step) {
    case 1:
      return <>ספרו לנו על {a('העסק')}</>;
    case 2:
      return <>מתי אפשר {a('לקבוע תור')}?</>;
    case 3:
      return <>אילו {a('שירותים')} אתם נותנים?</>;
    case 4:
      return <>איך {a('העמוד שלכם')} ייראה?</>;
    default:
      return published ? <>העמוד {a('באוויר')}</> : <>כמעט {a('מוכן')}</>;
  }
}

const CATEGORY_ICON: Record<string, typeof Scissors> = {
  barber: Scissors,
  hair: Wind,
  nails: Hand,
  brows_lashes: Eye,
  cosmetics: Sparkles,
  grooming: Droplet,
  fitness: Dumbbell,
  other: Store,
};

/** Moves in from the side the visitor is heading to; just fades with reduced motion. */
function Slide({ id, back, children }: { id: string | number; back: boolean; children: ReactNode }) {
  return (
    <div key={id} className={back ? 'wizard-slide wizard-back' : 'wizard-slide'}>
      {children}
    </div>
  );
}

/** Step 1 when there is no business yet: one question per screen, then creates it. */
function CreateBusiness({ onCreated }: { onCreated: (id: string) => void }) {
  const [v, setV] = useState({
    name: '',
    category: 'barber',
    address: '',
    city: '',
    phone: '',
    whatsapp: '',
  });
  const taxonomy = useTaxonomy().data;
  const [part, setPart] = useState(0);
  const [contactOpen, setContactOpen] = useState(false);
  const [back, setBack] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  const formId = useId();
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus follows the screen change
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    question.current?.focus({ preventScroll: true });
  }, [part]);
  const go = (n: number) => {
    setBack(n < part);
    setPart(n);
  };
  const PARTS = 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (part === 0) {
      if (!v.name.trim()) {
        setErrors({ name: 'מה שם העסק?' });
        return;
      }
      setErrors({});
      go(1);
      return;
    }
    if (part === 1) {
      go(2);
      return;
    }
    const parsed = BusinessDetailsInput.safeParse({
      ...v,
      category: baseCategory(v.category),
      categoryKey: v.category,
    });
    if (!parsed.success) {
      const f = fieldErrors(parsed.error);
      const mapped = Object.fromEntries(Object.entries(f).map(([k, c]) => [k, fieldMessage(c) ?? '']));
      setErrors(mapped);
      setFormError(he.errors.VALIDATION_FAILED);
      if (mapped.name) go(0);
      else setContactOpen(true);
      return;
    }
    setBusy(true);
    setFormError(null);
    setErrors({});
    try {
      const r = await api<{ id: string }>('/biz', { method: 'POST', json: parsed.data });
      onCreated(r.id);
    } catch (err) {
      const d = describeFailure(err);
      setErrors(d.fields);
      setFormError(d.form);
      if (d.fields.name) go(0);
      else if (Object.keys(d.fields).length > 0) setContactOpen(true);
      setBusy(false);
    }
  }
  const tb = t.business;
  const categories =
    taxonomy?.categories ?? Object.entries(he.categories).map(([key, label]) => ({ key, label }));
  const questions = ['איך קוראים לעסק?', 'במה העסק עוסק?', 'איפה אפשר למצוא אתכם?'];
  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="wizard-dots" aria-hidden>
        {Array.from({ length: PARTS }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed number of dots
            key={i}
            data-state={i === part ? 'current' : i < part ? 'done' : undefined}
          />
        ))}
      </div>
      <FormError message={formError} />
      <Slide id={part} back={back}>
        <h2
          ref={question}
          tabIndex={-1}
          className="mb-4 text-[1.35rem] font-extrabold outline-none sm:text-[1.5rem]"
        >
          <span className="sr-only">{`${part + 1} מתוך ${PARTS}: `}</span>
          {questions[part]}
        </h2>
        {part === 0 && (
          <Field label={tb.name} error={errors.name} hint="כך הלקוחות יראו את העסק בעמוד ובתזכורות.">
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                autoComplete="organization"
                maxLength={80}
                value={v.name}
                className="min-h-14 text-[18px]"
                onChange={(e) => setV({ ...v, name: e.target.value })}
              />
            )}
          </Field>
        )}
        {part === 1 && (
          <fieldset>
            <legend className="sr-only">{tb.category}</legend>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {categories.map((c) => {
                const Icon = CATEGORY_ICON[baseCategory(c.key)] ?? Store;
                return (
                  <label key={c.key} className="wizard-tile">
                    <input
                      type="radio"
                      name="category"
                      value={c.key}
                      checked={v.category === c.key}
                      onChange={() => setV({ ...v, category: c.key })}
                      className="sr-only"
                    />
                    <span className="wizard-tile-icon">
                      <Icon className="size-[1.35rem]" aria-hidden />
                    </span>
                    <span className="text-[14.5px] font-bold">{c.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {part === 2 && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">אפשר להוסיף כתובת ופרטי קשר גם אחרי ההקמה.</p>
            <Fold
              icon={<Store className="size-5" aria-hidden />}
              title="כתובת ופרטי קשר"
              summary="לא חובה"
              open={contactOpen}
              onToggle={() => setContactOpen(!contactOpen)}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="כתובת (רחוב ומספר)" optional error={errors.address}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      autoComplete="street-address"
                      maxLength={160}
                      value={v.address}
                      onChange={(e) => setV({ ...v, address: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={tb.city} optional error={errors.city}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      autoComplete="address-level2"
                      value={v.city}
                      onChange={(e) => setV({ ...v, city: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={tb.phone} optional error={errors.phone}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      autoComplete="tel"
                      value={v.phone}
                      onChange={(e) => setV({ ...v, phone: e.target.value })}
                    />
                  )}
                </Field>
                <div>
                  <Field label="וואטסאפ" optional error={errors.whatsapp} hint={WHATSAPP_HINT}>
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        type="tel"
                        inputMode="tel"
                        dir="ltr"
                        value={v.whatsapp}
                        onChange={(e) => setV({ ...v, whatsapp: e.target.value })}
                      />
                    )}
                  </Field>
                  {v.phone.trim() && !v.whatsapp.trim() && (
                    <button
                      type="button"
                      className="mt-1.5 cursor-pointer text-[13px] font-bold text-accent-ink underline-offset-4 hover:underline"
                      onClick={() => setV({ ...v, whatsapp: v.phone })}
                    >
                      אותו מספר כמו הטלפון
                    </button>
                  )}
                </div>
              </div>
            </Fold>
          </div>
        )}
      </Slide>
      {part > 0 && (
        <div className="design-preview business-design-preview @container">
          <p className="design-preview-tag">כך העמוד מתחיל להיראות</p>
          <div className="design-preview-cover" aria-hidden />
          <div className="design-preview-body">
            <ProfileAvatar image={null} style="auto" name={v.name} />
            <span className="min-w-0 text-center wrap-anywhere font-extrabold text-ink">{v.name.trim()}</span>
            <span className="text-sm text-muted">{categoryName(taxonomy, v.category)}</span>
          </div>
        </div>
      )}
      <WizardProgress.Provider value={(part + 1) / PARTS / STEPS.length}>
        <WizardBar onBack={part > 0 ? () => go(part - 1) : undefined}>
          <NextButton type="submit" form={formId} loading={busy}>
            {part < PARTS - 1 ? 'המשך' : contactOpen ? t.saveAndContinue : 'המשך לשעות הפעילות'}
          </NextButton>
        </WizardBar>
      </WizardProgress.Provider>
    </form>
  );
}

function VerifyBanner() {
  const { user, emailConfigured } = useSession();
  const [sent, setSent] = useState(false);
  if (!user || user.emailVerified || !emailConfigured) return null;
  return (
    <div
      role="note"
      className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-xl border border-line bg-white p-3 text-[14px] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
    >
      <MailWarning className="mt-0.5 size-5 text-accent-hover sm:mt-0" aria-hidden />
      <span>אמתו את כתובת האימייל של החשבון.</span>
      <Button
        variant="ghost"
        size="sm"
        className="col-start-2 justify-self-start sm:col-start-auto"
        disabled={sent}
        onClick={() => {
          setSent(true);
          void api('/auth/verify/resend', { method: 'POST' }).catch(() => setSent(false));
        }}
      >
        {sent ? 'נשלח' : 'שליחת קישור אימות'}
      </Button>
    </div>
  );
}

export function OnboardingPage() {
  useTitle(`${t.title} · 9line`);
  const session = useSession();
  const current = useCurrentBusiness();
  const [businessId, setBusinessId] = useState<string | null>(current?.id ?? null);
  useEffect(() => {
    if (!businessId && current) setBusinessId(current.id);
  }, [current, businessId]);
  const { data: bundle, error, loading, reload } = useBusinessLoader(businessId);
  const done = bundle?.business.onboardingStep ?? 0;
  const [step, setStep] = useState<number | null>(null);
  const active = step ?? Math.min(done + 1, 5);
  // Which way the step slides: back to an earlier step, or on to the next. Worked out once per
  // step change, so a re-render (after a save) doesn't replay the slide.
  const waiting = session.loading || (!!businessId && loading && !bundle);
  const shown = useRef<number | null>(null);
  const goingBack = useRef(false);
  if (!waiting && shown.current !== active) {
    goingBack.current = shown.current !== null && active < shown.current;
    shown.current = active;
  }
  const back = goingBack.current;
  const heading = useRef<HTMLHeadingElement>(null);
  const [barSlot, setBarSlot] = useState<HTMLDivElement | null>(null);
  const focused = useRef<number | null>(null);
  useEffect(() => {
    if (waiting || focused.current === active) return;
    const first = focused.current === null;
    focused.current = active;
    if (first) return;
    // A new screen starts at its top, and screen readers hear its question.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    heading.current?.focus({ preventScroll: true });
  }, [active, waiting]);

  async function complete(n: number, theme?: Pick<PageTheme, 'accent' | 'gradientEnd' | 'logoStyle'>) {
    if (!bundle) return;
    if (n === 4) {
      await api(bizPath(bundle, '/onboarding-step'), { method: 'POST', json: { step: n, ...theme } });
    } else if (n < 4 && n > done) {
      await api(bizPath(bundle, '/onboarding-step'), { method: 'POST', json: { step: n } }).catch(() => {});
    }
    setStep(Math.min(n + 1, 5));
    reload();
  }

  if (waiting) return <FullPageSpinner />;

  const published = bundle?.business.status === 'published';
  const reached = businessId ? done : 0;
  const steps = STEPS.map((label, i) => ({ label, done: i + 1 <= reached, reachable: i + 1 <= reached + 1 }));
  const toPrevious = () => setStep(Math.max(1, active - 1));
  // Order: details → hours → services → logo and photos (optional) → publish and share.
  const intro =
    active === 1
      ? businessId
        ? t.intro.details
        : null
      : active === 2
        ? t.availability.body
        : active === 3
          ? t.services.body
          : active === 4
            ? he.onboarding.intro.design
            : published
              ? null
              : t.intro.publish;

  return (
    <WizardBarSlot.Provider value={barSlot}>
      <WizardProgress.Provider value={published ? 1 : active / STEPS.length}>
        <div className="wizard-page">
          <SkipLink />
          <header className="wizard-top">
            <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
              <Link to="/" aria-label={he.a11y.homeLink} className="shrink-0">
                <Logo className="h-6 w-auto sm:h-7" />
              </Link>
              {bundle && (
                <Link to="/app" className="wizard-later press">
                  {t.later}
                </Link>
              )}
            </div>
          </header>
          <main id="main" className="wizard-main">
            <VerifyBanner />
            <div className="wizard-head">
              <StepMenu steps={steps} current={active} onPick={setStep} />
            </div>
            <div className="wizard-card">
              <Slide id={active} back={back}>
                <div className="wizard-intro">
                  <h1 ref={heading} tabIndex={-1} className="wizard-title">
                    <StepHeading step={active} published={published} />
                  </h1>
                  {intro && <p className="wizard-sub">{intro}</p>}
                </div>
                {error && <ErrorState message={error.message} onRetry={reload} />}
                {!businessId && (
                  <CreateBusiness
                    onCreated={(id) => {
                      setCurrentBusiness(id);
                      setBusinessId(id);
                      setStep(2);
                      void session.refresh();
                    }}
                  />
                )}
                {bundle && active === 1 && (
                  <DetailsForm
                    bundle={bundle}
                    submitLabel={t.saveAndContinue}
                    onSaved={() => void complete(1)}
                    renderActions={({ busy, formId }) => (
                      <WizardBar>
                        <NextButton type="submit" form={formId} loading={busy}>
                          {t.saveAndContinue}
                        </NextButton>
                      </WizardBar>
                    )}
                  />
                )}
                {bundle && active === 2 && (
                  <div className="flex flex-col gap-5">
                    <HoursEditor
                      bundle={bundle}
                      submitLabel={t.saveAndContinue}
                      onSaved={() => void complete(2)}
                      renderActions={({ busy, formId }) => (
                        <WizardBar onBack={toPrevious}>
                          <NextButton type="submit" form={formId} loading={busy}>
                            {t.saveAndContinue}
                          </NextButton>
                        </WizardBar>
                      )}
                    />
                    <ExceptionsFold bundle={bundle} />
                  </div>
                )}
                {bundle && active === 3 && (
                  <ServicesStep
                    reload={reload}
                    bundle={bundle}
                    onBack={toPrevious}
                    onNext={() => void complete(3)}
                  />
                )}
                {bundle && active === 4 && (
                  <DesignStep
                    key={bundle.business.id}
                    bundle={bundle}
                    reload={reload}
                    onBack={toPrevious}
                    onNext={(theme) => complete(4, theme)}
                  />
                )}
                {bundle && active === 5 && (
                  <div className="flex flex-col gap-6">
                    {published ? (
                      <>
                        <div
                          role="status"
                          className="flex items-center gap-3 rounded-2xl bg-success/10 p-4 text-success"
                        >
                          <span className="flex size-11 shrink-0 animate-[pop_var(--duration-base)_var(--ease-out)] items-center justify-center rounded-full bg-success text-white">
                            <Check className="size-5" strokeWidth={3} aria-hidden />
                          </span>
                          <span>
                            <span className="block font-extrabold">{t.publish.published}</span>
                            <span className="block text-[14px] text-ink/75">{t.success.body}</span>
                          </span>
                        </div>
                        <ShareLink slug={bundle.business.slug} />
                        <CalendarPrompt bundle={bundle} />
                        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
                          <LinkButton to="/app" size="lg" variant="primary">
                            {t.publish.toDashboard}
                          </LinkButton>
                          <Link
                            to="/app/page"
                            className="text-[14px] font-bold underline decoration-accent decoration-2 underline-offset-4"
                          >
                            {t.success.design}
                          </Link>
                        </div>
                      </>
                    ) : (
                      <PublishPanel
                        bundle={bundle}
                        onPublished={() => {
                          reload();
                          void session.refresh();
                        }}
                        renderActions={({ busy, ready, formId, label }) => (
                          <WizardBar onBack={toPrevious}>
                            <NextButton type="submit" form={formId} loading={busy} disabled={!ready}>
                              {label}
                            </NextButton>
                          </WizardBar>
                        )}
                      />
                    )}
                  </div>
                )}
              </Slide>
            </div>
            <div ref={setBarSlot} className="wizard-bar" />
          </main>
        </div>
      </WizardProgress.Provider>
    </WizardBarSlot.Provider>
  );
}

/** Vacations and special days: optional, so folded away under the weekly hours. */
function ExceptionsFold({ bundle }: { bundle: NonNullable<ReturnType<typeof useBusinessLoader>['data']> }) {
  const [open, setOpen] = useState(false);
  return (
    <Fold
      open={open}
      onToggle={() => setOpen((o) => !o)}
      icon={<CalendarOff className="size-5" />}
      title={he.availability.exceptions}
      summary="לא חובה. אפשר להוסיף גם אחר כך"
    >
      <ExceptionsEditor bundle={bundle} />
    </Fold>
  );
}

function ServicesStep({
  bundle,
  reload,
  onBack,
  onNext,
}: {
  bundle: NonNullable<ReturnType<typeof useBusinessLoader>['data']>;
  reload: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [active, setActive] = useState(0);
  const [team, setTeam] = useState(false);
  const [products, setProducts] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <ServicesEditor bundle={bundle} onChanged={setActive} />
      <Fold
        open={team}
        onToggle={() => setTeam(!team)}
        icon={<UsersRound className="size-5" />}
        title="מי מקבל תורים בעסק?"
        summary={bundle.staff
          .filter((s) => s.isActive)
          .map((s) => s.displayName)
          .join(' · ')}
      >
        <p className="mb-3 text-sm text-muted">
          הפרופיל שלך כבר ברשימה. אפשר להוסיף אנשי צוות, להעלות תמונה ולבחור לכל אחד שירותים ושעות. הלקוחות
          יוכלו לבחור עם מי לקבוע או לבחור ״לא משנה לי״.
        </p>
        <TeamEditor bundle={bundle} reload={reload} />
      </Fold>
      <Fold
        open={products}
        onToggle={() => setProducts(!products)}
        icon={<Package className="size-5" />}
        title="מוצרים בעסק"
        summary="לא חובה · תמונות ומחירים לתצוגה בלבד"
      >
        {products && <ProductsEditor bundle={bundle} />}
      </Fold>
      {active === 0 && (
        <p id="services-need" className="text-center text-[13px] text-muted">
          צריך לפחות שירות פעיל אחד כדי להמשיך.
        </p>
      )}
      <WizardBar onBack={onBack}>
        <NextButton
          disabled={active === 0}
          onClick={onNext}
          aria-describedby={active === 0 ? 'services-need' : undefined}
        >
          {t.saveAndContinue}
        </NextButton>
      </WizardBar>
    </div>
  );
}
