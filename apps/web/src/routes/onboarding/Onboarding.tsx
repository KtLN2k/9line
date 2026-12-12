import { BusinessDetailsInput, baseCategory, fieldErrors, type PageTheme } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  Check,
  ChevronDown,
  Droplet,
  Dumbbell,
  Eye,
  Hand,
  MailWarning,
  Scissors,
  Sparkles,
  Store,
  Wind,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, ErrorState, Field, FormError, Input, LinkButton, Logo, SkipLink } from '../../components/ui';
import { api } from '../../lib/api';
import { setCurrentBusiness, useCurrentBusiness, useSession } from '../../lib/session';
import { useTaxonomy } from '../../lib/taxonomy';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusinessLoader } from '../app/BusinessContext';
import { CalendarPrompt } from '../app/CalendarPrompt';
import { DetailsForm, ExceptionsEditor, HoursEditor, ServicesEditor, WHATSAPP_HINT } from '../app/editors';
import { describeFailure, fieldMessage } from '../app/kit';
import { PublishPanel, ShareLink } from '../app/publish';
import { FullPageSpinner } from '../RequireAuth';
import { DesignStep } from './DesignStep';

const t = he.onboarding;
const STEPS = t.steps;

function Stepper({ current, done, onPick }: { current: number; done: number; onPick: (n: number) => void }) {
  const list = useRef<HTMLOListElement>(null);
  // On a phone not every step fits: keep the current one in view (inside the list only, so the
  // page itself never scrolls sideways).
  useEffect(() => {
    const ol = list.current;
    const li = ol?.children[current - 1] as HTMLElement | undefined;
    if (!ol || !li || ol.scrollWidth <= ol.clientWidth) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ol.scrollTo({
      left: li.offsetLeft - (ol.clientWidth - li.offsetWidth) / 2,
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [current]);
  return (
    <nav aria-label="שלבי ההקמה">
      <ol ref={list} className="no-scrollbar relative flex gap-1 overflow-x-auto sm:gap-2">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const reachable = n <= done + 1;
          const isCurrent = n === current;
          const isDone = n <= done;
          return (
            <li key={label} className="flex-1">
              <button
                type="button"
                disabled={!reachable}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onPick(n)}
                className={`press flex w-full min-w-24 flex-col gap-1.5 rounded-lg px-1 pt-1 pb-2 text-start transition-colors duration-[var(--duration-fast)] enabled:hover:bg-white disabled:cursor-not-allowed`}
              >
                <span
                  aria-hidden
                  className={`h-1 w-full rounded-full ${isCurrent ? 'bg-accent' : isDone ? 'bg-accent-hover' : 'bg-line'}`}
                />
                <span
                  className={`flex items-center gap-1 text-[13px] ${isCurrent ? 'font-extrabold text-ink' : isDone ? 'font-bold text-ink' : 'text-muted'}`}
                >
                  {isDone && !isCurrent && <Check className="size-3.5 shrink-0" aria-hidden />}
                  <span className="sr-only">{he.booking.stepOf(n, STEPS.length)}: </span>
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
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
  const [back, setBack] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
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
      setBusy(false);
    }
  }
  const tb = t.business;
  const categories =
    taxonomy?.categories ?? Object.entries(he.categories).map(([key, label]) => ({ key, label }));
  const questions = ['איך קוראים לעסק?', 'במה העסק עוסק?', 'איפה אפשר למצוא אתכם?'];
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex items-center gap-1.5" aria-hidden>
        {Array.from({ length: PARTS }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed number of dots
            key={i}
            className={`h-1.5 rounded-full transition-all duration-[var(--duration-base)] ${i === part ? 'w-7 bg-accent' : i < part ? 'w-3 bg-accent-hover' : 'w-3 bg-line'}`}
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
        )}
      </Slide>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Button type="submit" size="lg" loading={busy}>
          {part < PARTS - 1 ? 'המשך' : t.saveAndContinue}
        </Button>
        {part > 0 && (
          <Button type="button" variant="ghost" size="lg" onClick={() => go(part - 1)}>
            חזרה
          </Button>
        )}
      </div>
    </form>
  );
}

function VerifyBanner() {
  const { user } = useSession();
  const [sent, setSent] = useState(false);
  if (!user || user.emailVerified) return null;
  return (
    <div
      role="note"
      className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-xl border border-line bg-white p-3 text-[14px] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
    >
      <MailWarning className="mt-0.5 size-5 text-accent-hover sm:mt-0" aria-hidden />
      <span>כדאי לאמת את כתובת האימייל כדי שנוכל לשלוח לך התראות על תורים.</span>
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
  // Which way the step card slides: back to an earlier step, or on to the next.
  const lastStep = useRef(active);
  const back = active < lastStep.current;
  useEffect(() => {
    lastStep.current = active;
  }, [active]);

  async function complete(n: number, theme?: Pick<PageTheme, 'accent' | 'gradientEnd' | 'logoStyle'>) {
    if (!bundle) return;
    if (n === 4) {
      await api(bizPath(bundle, '/onboarding-step'), { method: 'POST', json: { step: n, ...theme } });
    } else if (n < 4 && n > done) {
      await api(bizPath(bundle, '/onboarding-step'), { method: 'POST', json: { step: n } }).catch(() => {});
    }
    setStep(Math.min(n + 1, 5));
    reload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (session.loading || (businessId && loading && !bundle)) return <FullPageSpinner />;

  const published = bundle?.business.status === 'published';
  // Order: details → hours → services → logo and photos (optional) → publish and share.
  const heading =
    active === 1
      ? t.business.title
      : active === 2
        ? t.availability.title
        : active === 3
          ? t.services.title
          : active === 4
            ? 'איך העמוד שלכם ייראה?'
            : published
              ? t.success.title
              : t.publish.title;

  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
          {bundle && (
            <Link to="/app" className="text-[14px] font-bold text-muted hover:text-ink">
              {t.later}
            </Link>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 pt-6 pb-16 sm:px-6">
        <VerifyBanner />
        <Stepper current={active} done={businessId ? done : 0} onPick={setStep} />
        <div className="mt-6 overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4 sm:p-8">
          <Slide id={active} back={back}>
            <p className="text-[13px] font-bold text-muted">{he.booking.stepOf(active, 5)}</p>
            <h1 className="mt-1 mb-5 text-[1.5rem] leading-tight font-extrabold sm:text-[1.75rem]">
              {heading}
            </h1>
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
              <>
                <p className="-mt-3 mb-5 text-[15px] text-muted">{t.intro.details}</p>
                <DetailsForm
                  bundle={bundle}
                  submitLabel={t.saveAndContinue}
                  onSaved={() => void complete(1)}
                />
              </>
            )}
            {bundle && active === 2 && (
              <div className="flex flex-col gap-8">
                <p className="-mt-3 text-[15px] text-muted">{t.availability.body}</p>
                <HoursEditor
                  bundle={bundle}
                  submitLabel={t.saveAndContinue}
                  onSaved={() => void complete(2)}
                />
                <details className="group rounded-xl border border-line p-4">
                  <summary className="tap -m-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg p-2 font-bold">
                    {he.availability.exceptions}
                    <ChevronDown
                      className="size-5 text-muted transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <div className="mt-4">
                    <ExceptionsEditor bundle={bundle} />
                  </div>
                </details>
              </div>
            )}
            {bundle && active === 3 && <ServicesStep bundle={bundle} onNext={() => void complete(3)} />}
            {bundle && active === 4 && (
              <DesignStep
                key={bundle.business.id}
                bundle={bundle}
                reload={reload}
                onNext={(theme) => complete(4, theme)}
              />
            )}
            {bundle && active === 5 && (
              <div className="flex flex-col gap-6">
                {published ? (
                  <>
                    <div
                      role="status"
                      className="flex items-center gap-3 rounded-xl bg-success/10 p-4 text-success"
                    >
                      <span className="flex size-10 shrink-0 animate-[pop_var(--duration-base)_var(--ease-out)] items-center justify-center rounded-full bg-success text-white">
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
                  <>
                    <p className="-mt-3 text-[15px] text-muted">{t.intro.publish}</p>
                    <PublishPanel
                      bundle={bundle}
                      onPublished={() => {
                        reload();
                        void session.refresh();
                      }}
                    />
                  </>
                )}
              </div>
            )}
          </Slide>
        </div>
      </main>
    </div>
  );
}

function ServicesStep({
  bundle,
  onNext,
}: {
  bundle: NonNullable<ReturnType<typeof useBusinessLoader>['data']>;
  onNext: () => void;
}) {
  const [active, setActive] = useState(0);
  return (
    <div className="flex flex-col gap-5">
      <p className="-mt-3 text-[15px] text-muted">{t.services.body}</p>
      <ServicesEditor bundle={bundle} onChanged={setActive} />
      <div className="flex flex-col gap-2 border-t border-line pt-5">
        <div>
          <Button size="lg" disabled={active === 0} onClick={onNext} aria-describedby="services-need">
            {t.saveAndContinue}
          </Button>
        </div>
        {active === 0 && (
          <p id="services-need" className="text-[13px] text-muted">
            צריך לפחות שירות פעיל אחד כדי להמשיך.
          </p>
        )}
      </div>
    </div>
  );
}
