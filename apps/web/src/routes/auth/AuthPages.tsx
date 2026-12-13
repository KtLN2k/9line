import { LoginInput, RegisterFormInput } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CheckCircle2, Eye, EyeOff, Info } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { siApple } from 'simple-icons';
import { Button, Field, FormError, Input, LinkButton, Skeleton } from '../../components/ui';
import { ApiFailure, api } from '../../lib/api';
import { GOOGLE_IOS_CLIENT_ID, isNativeApp, nativePlatform, nativeSignIn } from '../../lib/native';
import {
  isSignInCancelled,
  type NativeProvider,
  type NativeProviderInfo,
  nativeSignInProviders,
} from '../../lib/nativeAuth';
import { useSession } from '../../lib/session';
import { useTitle } from '../../lib/useTitle';
import { AuthFrame, AuthLayout } from './AuthLayout';

const a = he.auth;
const footerLink =
  'font-semibold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-accent';
const submitClass = 'mt-1 w-full min-h-[3.25rem]! text-[17px]!';

function PasswordInput({
  id,
  name = 'password',
  describedBy,
  invalid,
  autoComplete,
  enterKeyHint,
  value,
  onChange,
}: {
  id: string;
  name?: 'password' | 'confirmPassword';
  describedBy?: string;
  invalid: boolean;
  autoComplete: string;
  enterKeyHint?: 'go' | 'done' | 'next';
  value: string;
  onChange: (v: string) => void;
}) {
  const [shown, setShown] = useState(false);
  const showLabel = name === 'confirmPassword' ? a.showConfirmPassword : a.showPassword;
  const hideLabel = name === 'confirmPassword' ? a.hideConfirmPassword : a.hidePassword;
  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={shown ? 'text' : 'password'}
        dir="ltr"
        autoComplete={autoComplete}
        enterKeyHint={enterKeyHint}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className="pe-12"
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? hideLabel : showLabel}
        aria-pressed={shown}
        className="absolute inset-y-0 end-0 inline-flex w-12 items-center justify-center rounded-e-[var(--radius-control)] text-muted transition-colors hover:text-ink"
      >
        {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

/** Google's standard four-colour "G" for sign-in buttons (per Google's sign-in branding guidelines). */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="size-[18px]" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const providerButton =
  'press flex min-h-[3.25rem] items-center justify-center gap-2.5 rounded-[var(--radius-control)] text-[16px] font-semibold ' +
  'transition-[background-color,border-color,transform] duration-[var(--duration-hover)] ease-[var(--ease-out)]';

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
      <path d={siApple.path} />
    </svg>
  );
}

type OAuthProps = {
  next: string;
  /** Shown under the buttons, above the "or" line (the sign-up tab's terms line). */
  note?: ReactNode;
  /** Told whether any button is on screen, so the page can place what goes with them. */
  onShown?: (shown: boolean) => void;
};

/**
 * Google and Apple, at the top of the form, above an "or" line: on a phone they are seen before the
 * fields, not after typing everything in. Only providers the server has credentials for are offered.
 */
function OAuthButtons(props: OAuthProps) {
  // Inside the app, Google and Apple use the phone's own sign-in screens, not the web redirects.
  if (isNativeApp()) return <NativeOAuthButtons {...props} />;
  return <WebOAuthButtons {...props} />;
}

function OrDivider() {
  return (
    <p className="flex items-center gap-3 text-[13px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
      {a.or}
    </p>
  );
}

/**
 * The app's Google and Apple buttons. Only providers that work on this phone are shown (nothing
 * greyed out, see nativeSignInProviders). The phone's sign-in returns a one-time code; the server
 * redeems it and answers with the app's session.
 */
function NativeOAuthButtons({ next, note, onShown }: OAuthProps) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [info, setInfo] = useState<NativeProviderInfo | null>(null);
  const [busy, setBusy] = useState<NativeProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<NativeProviderInfo>('/auth/providers').then(setInfo, () => setInfo({}));
  }, []);
  const shown = info ? nativeSignInProviders(nativePlatform(), info, GOOGLE_IOS_CLIENT_ID) : [];
  const anyShown = shown.length > 0;
  useEffect(() => onShown?.(anyShown), [anyShown, onShown]);
  if (!anyShown) return null;

  async function signIn(provider: NativeProvider) {
    setError(null);
    setBusy(provider);
    try {
      const credential = await nativeSignIn(provider, info?.googleWebClientId);
      if (!credential) {
        setError(a.oauthErrors.failed);
        return;
      }
      await api(`/auth/native/${provider}`, { method: 'POST', json: credential });
      await refresh();
      navigate(next, { replace: true });
    } catch (err) {
      if (isSignInCancelled(err)) return;
      setError(err instanceof ApiFailure ? err.message : a.oauthErrors.failed);
    } finally {
      setBusy(null);
    }
  }

  const buttons = {
    google: {
      label: a.withGoogle,
      icon: <GoogleG />,
      className: 'border border-ink/15 bg-white text-ink hover:border-ink/40',
    },
    // Apple's own button style for Sign in with Apple: black, white mark and text.
    apple: { label: a.withApple, icon: <AppleMark />, className: 'bg-black text-white hover:bg-black/85' },
  } as const;
  return (
    <div className="mt-5 flex flex-col gap-2.5">
      <FormError message={error} />
      {shown.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => void signIn(p)}
          disabled={busy !== null}
          aria-busy={busy === p || undefined}
          className={`${providerButton} ${buttons[p].className} disabled:opacity-60`}
        >
          {buttons[p].icon}
          {buttons[p].label}
        </button>
      ))}
      {note}
      <div className="mt-1.5">
        <OrDivider />
      </div>
    </div>
  );
}

function WebOAuthButtons({ next, note, onShown }: OAuthProps) {
  const [providers, setProviders] = useState<{ google: boolean; apple: boolean } | null>(null);
  useEffect(() => {
    api<{ google: boolean; apple: boolean }>('/auth/providers').then(setProviders, () =>
      setProviders({ google: false, apple: false }),
    );
  }, []);
  const q = `?returnTo=${encodeURIComponent(next)}`;
  const list = [
    {
      key: 'google' as const,
      label: a.withGoogle,
      name: 'Google',
      icon: <GoogleG />,
      on: 'border border-ink/15 bg-white text-ink hover:border-ink/40',
    },
    {
      key: 'apple' as const,
      label: a.withApple,
      name: 'Apple',
      icon: <AppleMark />,
      on: 'bg-accent text-white hover:bg-accent-hover',
    },
  ];
  // A provider that is not set up is not offered at all; until the answer comes, both wait as placeholders.
  const shown = providers ? list.filter((p) => providers[p.key]) : list;
  const anyShown = shown.length > 0;
  useEffect(() => onShown?.(anyShown), [anyShown, onShown]);
  if (!anyShown) return null;
  return (
    <div className="mt-5 flex flex-col gap-2.5" aria-busy={!providers || undefined}>
      <div className={`grid gap-2.5 ${shown.length > 1 ? 'sm:grid-cols-2' : ''}`}>
        {shown.map((p) =>
          providers ? (
            <a
              key={p.key}
              href={`/api/v1/auth/oauth/${p.key}/start${q}`}
              className={`${providerButton} ${p.on}`}
            >
              {p.icon}
              {p.label}
            </a>
          ) : (
            <button
              key={p.key}
              type="button"
              disabled
              className={`${providerButton} cursor-not-allowed border border-line bg-paper text-ink/45`}
            >
              {p.icon}
              {p.label}
            </button>
          ),
        )}
      </div>
      {note}
      <div className="mt-1.5">
        <OrDivider />
      </div>
    </div>
  );
}

function OAuthNotice() {
  const [params] = useSearchParams();
  const code = params.get('oauth') as keyof typeof a.oauthErrors | null;
  if (!code || !(code in a.oauthErrors)) return null;
  return <FormError message={a.oauthErrors[code]} />;
}

function safeNext(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/app';
}

type Mode = 'login' | 'register';
const MODES: Mode[] = ['login', 'register'];
const PATH: Record<Mode, string> = { login: '/login', register: '/register' };

/**
 * Sign in and sign up on one screen, one tab each. /login and /register open the same component in
 * the matching tab; switching tabs is a navigation, so Back and Forward move between them. The email
 * typed so far moves along (in memory and in history state, never in the URL); passwords never leave
 * the form, and each tab starts without the other tab's errors.
 */
export function AuthTabsPage() {
  const { user, loading } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mode: Mode = location.pathname.startsWith('/register') ? 'register' : 'login';
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState(() => {
    const st = location.state as { email?: unknown } | null;
    return typeof st?.email === 'string' ? st.email : '';
  });
  // Which way the content slides: towards the tab that was chosen.
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const tabs = useRef<Record<Mode, HTMLButtonElement | null>>({ login: null, register: null });
  useTitle(`${mode === 'login' ? a.loginTitle : a.registerTitle} · 9line`);

  if (!loading && user) return <Navigate to={mode === 'login' ? next : '/app'} replace />;

  function select(m: Mode, focus = false) {
    if (focus) tabs.current[m]?.focus();
    // Navigations render in a transition, so `mode` can lag the address bar for a moment:
    // compare with the live URL so a quick second key press is not swallowed.
    const current: Mode = window.location.pathname.startsWith('/register') ? 'register' : 'login';
    if (m === current) return;
    setDir(MODES.indexOf(m) > MODES.indexOf(current) ? 'fwd' : 'back');
    navigate({ pathname: PATH[m], search: location.search }, { state: { email } });
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    // RTL: the next tab is to the left. Count from the focused tab, for the same reason.
    const focused = MODES.findIndex((m) => tabs.current[m] === document.activeElement);
    const i = focused >= 0 ? focused : MODES.indexOf(mode);
    const to =
      e.key === 'ArrowLeft'
        ? MODES[(i + 1) % MODES.length]
        : e.key === 'ArrowRight'
          ? MODES[(i + MODES.length - 1) % MODES.length]
          : e.key === 'Home'
            ? MODES[0]
            : e.key === 'End'
              ? MODES[MODES.length - 1]
              : null;
    if (!to) return;
    e.preventDefault();
    select(to, true);
  }

  return (
    <AuthFrame photo={mode === 'login' ? 'barber' : 'nails'}>
      <div
        role="tablist"
        aria-label={a.tabsLabel}
        onKeyDown={onKeyDown}
        className="relative grid shrink-0 grid-cols-2 rounded-full bg-paper p-1"
      >
        <span
          aria-hidden
          className="auth-tab-indicator absolute inset-y-1 start-1 w-[calc(50%-0.25rem)] rounded-full bg-accent shadow-cta"
          data-mode={mode}
        />
        {MODES.map((m) => (
          <button
            key={m}
            ref={(el) => {
              tabs.current[m] = el;
            }}
            type="button"
            role="tab"
            id={`auth-tab-${m}`}
            aria-selected={mode === m}
            aria-controls="auth-panel"
            tabIndex={mode === m ? 0 : -1}
            onClick={() => select(m)}
            className={`relative z-10 min-h-11 rounded-full text-[16px] font-bold transition-colors duration-200 ${mode === m ? 'text-white' : 'text-ink/70 hover:text-ink'}`}
          >
            {m === 'login' ? a.loginTitle : a.signupTab}
          </button>
        ))}
      </div>
      <div
        key={mode}
        role="tabpanel"
        id="auth-panel"
        aria-labelledby={`auth-tab-${mode}`}
        className="auth-swap flex flex-1 flex-col pt-6"
        data-dir={dir}
      >
        {mode === 'login' ? (
          <LoginForm next={next} email={email} setEmail={setEmail} />
        ) : (
          <RegisterForm email={email} setEmail={setEmail} />
        )}
      </div>
    </AuthFrame>
  );
}

function EmailField({
  value,
  onChange,
  error,
  autoComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  autoComplete: string;
}) {
  return (
    <Field label={a.email} error={error || null}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          name="email"
          type="email"
          inputMode="email"
          enterKeyHint="next"
          dir="ltr"
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
        />
      )}
    </Field>
  );
}

function LoginForm({
  next,
  email,
  setEmail,
}: {
  next: string;
  email: string;
  setEmail: (v: string) => void;
}) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = LoginInput.safeParse({ email, password });
    if (!parsed.success) {
      setFields({
        email: parsed.error.issues.some((i) => i.path[0] === 'email') ? a.errors.email : '',
        password: parsed.error.issues.some((i) => i.path[0] === 'password') ? a.errors.passwordMissing : '',
      });
      return;
    }
    setFields({});
    setBusy(true);
    try {
      await api('/auth/login', { method: 'POST', json: parsed.data });
      await refresh();
      // An internal link the owner came from (e.g. one booking) wins; otherwise "today".
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[1.875rem] leading-[1.1] font-bold tracking-[-0.02em] sm:text-[2.25rem]">
        {a.loginHeadline}
      </h1>
      <p className="mt-1.5 text-[16px] leading-relaxed text-muted">{a.loginSubtitle}</p>
      <OAuthNotice />
      <OAuthButtons next={next} />
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
        <FormError message={error} />
        <EmailField value={email} onChange={setEmail} error={fields.email} autoComplete="username" />
        <div className="flex flex-col gap-2">
          <Field label={a.password} error={fields.password || null}>
            {(ids) => (
              <PasswordInput
                {...ids}
                autoComplete="current-password"
                enterKeyHint="go"
                value={password}
                onChange={setPassword}
              />
            )}
          </Field>
          <Link
            to="/forgot-password"
            state={{ email }}
            className="self-end rounded-sm text-[14px] font-semibold text-accent-ink underline-offset-4 hover:underline"
          >
            {a.forgot}
          </Link>
        </div>
        <Button type="submit" size="lg" className={submitClass} loading={busy}>
          {a.loginCta}
        </Button>
      </form>
    </>
  );
}

function RegisterForm({ email, setEmail }: { email: string; setEmail: (v: string) => void }) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const legalLinksId = useId();
  const termsErrorId = useId();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The terms line sits with the Google/Apple buttons (a click there creates the account), or at the
  // bottom when none is offered.
  const [oauthShown, setOauthShown] = useState(false);
  const legalNote = (
    <p
      id={legalLinksId}
      className={`text-center text-[13px] leading-relaxed text-muted ${oauthShown ? '' : 'mt-4'}`}
    >
      {a.terms}{' '}
      <span className="inline-block whitespace-nowrap">
        <Link to="/terms" className="underline underline-offset-2 hover:text-ink">
          {he.legal.termsTitle}
        </Link>
        {' · '}
        <Link to="/privacy" className="underline underline-offset-2 hover:text-ink">
          {he.legal.privacyTitle}
        </Link>
      </span>
    </p>
  );

  const messages: Record<string, string> = {
    name: a.errors.name,
    email: a.errors.email,
    password: a.errors.weakPassword,
    confirmPassword: confirmPassword ? a.errors.passwordMismatch : a.errors.confirmPasswordMissing,
    acceptTerms: a.errors.termsRequired,
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = RegisterFormInput.safeParse({ name, email, password, confirmPassword, acceptTerms });
    if (!parsed.success) {
      const f: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key = String(i.path[0]);
        f[key] = messages[key] ?? '';
      }
      setFields(f);
      return;
    }
    setFields({});
    setBusy(true);
    try {
      const res = await api<{ verification?: { devLink?: string } }>('/auth/register', {
        method: 'POST',
        json: parsed.data,
      });
      if (res.verification?.devLink) sessionStorage.setItem('9line.devVerify', res.verification.devLink);
      await refresh();
      // A new owner sets up the business first.
      navigate('/onboarding', { replace: true });
    } catch (err) {
      if (err instanceof ApiFailure && err.fields.email === 'taken')
        setFields({ email: a.errors.emailTaken });
      else setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-[1.875rem] leading-[1.1] font-bold tracking-[-0.02em] sm:text-[2.25rem]">
        {a.registerHeadline}
      </h1>
      <p className="mt-1.5 text-[16px] leading-relaxed text-muted">{a.registerSubtitle}</p>
      <OAuthButtons next="/onboarding" note={oauthShown ? legalNote : null} onShown={setOauthShown} />
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
        <FormError message={error} />
        <Field label={a.name} error={fields.name || null}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="name"
              autoComplete="name"
              enterKeyHint="next"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
            />
          )}
        </Field>
        <EmailField value={email} onChange={setEmail} error={fields.email} autoComplete="email" />
        <Field label={a.password} hint={a.passwordHint} error={fields.password || null}>
          {(ids) => (
            <PasswordInput
              {...ids}
              autoComplete="new-password"
              enterKeyHint="next"
              value={password}
              onChange={setPassword}
            />
          )}
        </Field>
        <Field label={a.confirmPassword} error={fields.confirmPassword || null}>
          {(ids) => (
            <PasswordInput
              {...ids}
              name="confirmPassword"
              autoComplete="new-password"
              enterKeyHint="done"
              value={confirmPassword}
              onChange={setConfirmPassword}
            />
          )}
        </Field>
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px] font-medium text-ink">
            <input
              type="checkbox"
              name="acceptTerms"
              required
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              aria-invalid={Boolean(fields.acceptTerms) || undefined}
              aria-describedby={fields.acceptTerms ? `${legalLinksId} ${termsErrorId}` : legalLinksId}
              className="size-5 shrink-0 accent-accent"
            />
            {a.acceptTerms}
          </label>
          {fields.acceptTerms && (
            <p id={termsErrorId} className="text-[13px] font-medium text-danger">
              {fields.acceptTerms}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className={submitClass} loading={busy}>
          {a.registerCta}
        </Button>
      </form>
      {!oauthShown && legalNote}
    </>
  );
}

export function ForgotPasswordPage() {
  const location = useLocation();
  // The address typed on the sign-in tab comes along (history state only).
  const [email, setEmail] = useState(() => {
    const st = location.state as { email?: unknown } | null;
    return typeof st?.email === 'string' ? st.email : '';
  });
  const [state, setState] = useState<{ sent: boolean; delivery: boolean; devLink?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api<{ emailDelivery: boolean; devLink?: string }>('/auth/forgot', {
        method: 'POST',
        json: { email },
      });
      setState({ sent: true, delivery: res.emailDelivery, devLink: res.devLink });
    } catch (err) {
      setError(
        err instanceof ApiFailure && err.code === 'VALIDATION_FAILED'
          ? a.errors.email
          : err instanceof ApiFailure
            ? err.message
            : he.errors.INTERNAL,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={a.forgotTitle}
      subtitle={a.forgotBody}
      back={{ to: '/login', label: a.backToLogin }}
      footer={
        <Link to="/login" className={footerLink}>
          {a.loginTitle}
        </Link>
      }
    >
      {state ? (
        <div role="status" className="flex flex-col gap-3">
          <p className="flex items-start gap-2 text-[16px]">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            {a.forgotSent}
          </p>
          {!state.delivery && (
            <p className="flex items-start gap-2 rounded-[var(--radius-card)] bg-paper p-3 text-[14px]">
              <Info className="mt-0.5 size-4 shrink-0 text-accent-hover" aria-hidden />
              {a.emailUnavailable}
            </p>
          )}
          <DevLink href={state.devLink} />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormError message={error} />
          <Field label={a.email}>
            {({ id }) => (
              <Input
                id={id}
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {a.forgotCta}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

/** Local development only: the server returns the link when no email provider exists. */
export function DevLink({ href }: { href?: string }) {
  if (!href) return null;
  const local = href.replace(/^https?:\/\/[^/]+/, '');
  return (
    <p className="rounded-[var(--radius-card)] border border-dashed border-field p-3 text-[13px]">
      {a.devLink}{' '}
      <a href={local} className="font-bold underline">
        {local.startsWith('/verify') ? a.verifyTitle : a.resetTitle}
      </a>
    </p>
  );
}

function tokenFromHash(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

export function ResetPasswordPage() {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [token] = useState(tokenFromHash);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Keep the token out of history and referrers.
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setError(a.errors.weakPassword);
    setBusy(true);
    setError(null);
    try {
      await api('/auth/reset', { method: 'POST', json: { token, password } });
      await refresh();
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title={a.resetTitle} back={{ to: '/login', label: a.backToLogin }}>
      {!token ? (
        <div className="flex flex-col gap-4">
          <FormError message={a.resetInvalid} />
          <LinkButton to="/forgot-password" variant="secondary">
            {a.forgotCta}
          </LinkButton>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormError message={error} />
          <Field label={a.newPassword} hint={a.passwordHint}>
            {(ids) => (
              <PasswordInput {...ids} autoComplete="new-password" value={password} onChange={setPassword} />
            )}
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {a.resetCta}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const { refresh, user } = useSession();
  const [state, setState] = useState<'checking' | 'ok' | 'invalid'>('checking');
  useEffect(() => {
    const token = tokenFromHash();
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
    if (!token) {
      setState('invalid');
      return;
    }
    api('/auth/verify', { method: 'POST', json: { token } }).then(
      () => {
        setState('ok');
        void refresh();
      },
      () => setState('invalid'),
    );
  }, [refresh]);
  return (
    <AuthLayout title={a.verifyTitle}>
      {state === 'checking' && (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">{a.verifyChecking}</span>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      )}
      {state === 'ok' && (
        <div role="status" className="flex flex-col gap-5">
          <p className="flex items-center gap-2 text-[17px] font-bold">
            <CheckCircle2 className="size-6 text-success" aria-hidden />
            {a.verifyDone}
          </p>
          <LinkButton to={user ? '/app' : '/login'} size="lg">
            {a.continueToApp}
          </LinkButton>
        </div>
      )}
      {state === 'invalid' && (
        <div className="flex flex-col gap-4">
          <FormError message={a.verifyInvalid} />
          <LinkButton to={user ? '/app' : '/login'} variant="secondary">
            {a.continueToApp}
          </LinkButton>
        </div>
      )}
    </AuthLayout>
  );
}
