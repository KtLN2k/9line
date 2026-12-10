import { LoginInput, RegisterInput } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CheckCircle2, Eye, EyeOff, Info } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { siApple } from 'simple-icons';
import { Button, Field, FormError, Input, LinkButton, Skeleton } from '../../components/ui';
import { ApiFailure, api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { AuthLayout } from './AuthLayout';

const a = he.auth;
const footerLink =
  'font-semibold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-accent';
const submitClass = 'mt-1 w-full min-h-[3.25rem]! text-[17px]!';

function PasswordInput({
  id,
  describedBy,
  invalid,
  autoComplete,
  enterKeyHint,
  value,
  onChange,
}: {
  id: string;
  describedBy?: string;
  invalid: boolean;
  autoComplete: string;
  enterKeyHint?: 'go' | 'done' | 'next';
  value: string;
  onChange: (v: string) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name="password"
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
        aria-label={shown ? a.hidePassword : a.showPassword}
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

/**
 * Google and Apple, always in the same place. A provider is a working link only when the server has
 * its credentials; otherwise its button stays visibly off and a line under them says so plainly.
 */
function OAuthButtons({ next }: { next: string }) {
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
      on: 'bg-ink text-white hover:bg-graphite',
    },
  ];
  const off = providers ? list.filter((p) => !providers[p.key]) : [];
  return (
    <div className="mb-7 flex flex-col gap-2.5" aria-busy={!providers || undefined}>
      {list.map((p) =>
        providers?.[p.key] ? (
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
            aria-describedby={providers ? 'oauth-off' : undefined}
            className={`${providerButton} cursor-not-allowed border border-line bg-paper text-ink/45`}
          >
            <span className={providers ? 'opacity-50 grayscale' : ''}>{p.icon}</span>
            {p.label}
            {providers && (
              <span className="rounded-full bg-ink/6 px-2 py-0.5 text-[12px] font-medium text-muted">
                {a.providerOff}
              </span>
            )}
          </button>
        ),
      )}
      {off.length > 0 && (
        <p id="oauth-off" className="text-[13px] leading-relaxed text-muted">
          {a.providersOff(off.map((p) => p.name).join(' ועם '))}
        </p>
      )}
      <p className="mt-3 flex items-center gap-3 text-[13px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {a.or}
      </p>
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

export function LoginPage() {
  const { user, loading, refresh } = useSession();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={next} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = LoginInput.safeParse({ email, password });
    if (!parsed.success) {
      setFields({ email: parsed.error.issues.some((i) => i.path[0] === 'email') ? a.errors.email : '' });
      return;
    }
    setFields({});
    setBusy(true);
    try {
      await api('/auth/login', { method: 'POST', json: parsed.data });
      await refresh();
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={a.loginTitle}
      heading={a.loginHeadline}
      subtitle={a.loginSubtitle}
      footer={
        <p>
          {a.noAccount}{' '}
          <Link to="/register" className={footerLink}>
            {a.registerTitle}
          </Link>
        </p>
      }
    >
      <OAuthNotice />
      <OAuthButtons next={next} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError message={error} />
        <Field label={a.email} error={fields.email || null}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="email"
              type="email"
              inputMode="email"
              enterKeyHint="next"
              dir="ltr"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2.5">
          <Field label={a.password}>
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
            className="self-end rounded-sm text-[14px] font-medium text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            {a.forgot}
          </Link>
        </div>
        <Button type="submit" size="lg" className={submitClass} loading={busy}>
          {a.loginCta}
        </Button>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { user, loading, refresh } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to="/app" replace />;

  const fieldMessage = (key: string) =>
    key === 'name'
      ? a.errors.name
      : key === 'email'
        ? a.errors.email
        : key === 'password'
          ? a.errors.weakPassword
          : '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = RegisterInput.safeParse(form);
    if (!parsed.success) {
      const f: Record<string, string> = {};
      for (const i of parsed.error.issues) f[String(i.path[0])] = fieldMessage(String(i.path[0]));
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
    <AuthLayout
      title={a.registerTitle}
      heading={a.registerHeadline}
      subtitle={a.registerSubtitle}
      footer={
        <p>
          {a.haveAccount}{' '}
          <Link to="/login" className={footerLink}>
            {a.loginTitle}
          </Link>
        </p>
      }
    >
      <OAuthButtons next="/onboarding" />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError message={error} />
        <Field label={a.name} error={fields.name || null}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="name"
              autoComplete="name"
              enterKeyHint="next"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
            />
          )}
        </Field>
        <Field label={a.email} error={fields.email || null}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="email"
              type="email"
              inputMode="email"
              enterKeyHint="next"
              dir="ltr"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
            />
          )}
        </Field>
        <Field label={a.password} hint={a.passwordHint} error={fields.password || null}>
          {(ids) => (
            <PasswordInput
              {...ids}
              autoComplete="new-password"
              enterKeyHint="go"
              value={form.password}
              onChange={(v) => setForm({ ...form, password: v })}
            />
          )}
        </Field>
        <Button type="submit" size="lg" className={submitClass} loading={busy}>
          {a.registerCta}
        </Button>
      </form>
      <p className="mt-4 text-center text-[13px] leading-relaxed text-muted">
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
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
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
