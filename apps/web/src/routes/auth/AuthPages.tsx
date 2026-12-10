import { he } from '@9line/shared/i18n';
import { Eye, EyeOff, Info } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { Button, Field, Input, LinkButton } from '../../components/ui';
import { AuthLayout } from './AuthLayout';

const a = he.auth;

/**
 * Phase 2A: the screens are final, the account API is not wired yet (Phase 2B).
 * Controls are disabled and the screen says so — no fake sign-in.
 */
function NotOpenNotice() {
  return (
    <div
      role="note"
      className="mb-6 flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-paper p-4 text-[15px]"
    >
      <p className="flex items-start gap-2">
        <Info className="mt-0.5 size-5 shrink-0 text-accent-hover" aria-hidden />
        {a.comingSoon}
      </p>
      <LinkButton to="/b/demo-barber" variant="secondary" size="sm" className="self-start">
        {a.viewDemo}
      </LinkButton>
    </div>
  );
}

function PasswordInput({
  id,
  describedBy,
  invalid,
  autoComplete,
}: {
  id: string;
  describedBy?: string;
  invalid: boolean;
  autoComplete: string;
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
        required
        minLength={10}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className="pe-12"
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? a.hidePassword : a.showPassword}
        aria-pressed={shown}
        className="absolute inset-y-0 end-0 inline-flex w-12 items-center justify-center text-muted hover:text-ink"
      >
        {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

const prevent = (e: FormEvent) => e.preventDefault();

function EmailField() {
  return (
    <Field label={a.email}>
      {({ id }) => <Input id={id} name="email" type="email" dir="ltr" autoComplete="email" required />}
    </Field>
  );
}

export function LoginPage() {
  return (
    <AuthLayout
      title={a.loginTitle}
      subtitle={a.loginSubtitle}
      footer={
        <p>
          {a.noAccount}{' '}
          <Link to="/register" className="font-bold underline underline-offset-4">
            {a.registerTitle}
          </Link>
        </p>
      }
    >
      <NotOpenNotice />
      <form onSubmit={prevent} noValidate>
        <fieldset disabled className="flex flex-col gap-5">
          <EmailField />
          <Field label={a.password}>
            {(ids) => <PasswordInput {...ids} autoComplete="current-password" />}
          </Field>
          <Button type="submit" size="lg" className="w-full">
            {a.loginCta}
          </Button>
        </fieldset>
      </form>
      <Link
        to="/forgot-password"
        className="mt-4 inline-block text-[14px] font-bold underline underline-offset-4"
      >
        {a.forgot}
      </Link>
    </AuthLayout>
  );
}

export function RegisterPage() {
  return (
    <AuthLayout
      title={a.registerTitle}
      subtitle={a.registerSubtitle}
      footer={
        <p>
          {a.haveAccount}{' '}
          <Link to="/login" className="font-bold underline underline-offset-4">
            {a.loginTitle}
          </Link>
        </p>
      }
    >
      <NotOpenNotice />
      <form onSubmit={prevent} noValidate>
        <fieldset disabled className="flex flex-col gap-5">
          <Field label={a.name}>
            {({ id }) => <Input id={id} name="name" autoComplete="name" required />}
          </Field>
          <EmailField />
          <Field label={a.password} hint={a.passwordHint}>
            {(ids) => <PasswordInput {...ids} autoComplete="new-password" />}
          </Field>
          <Button type="submit" size="lg" className="w-full">
            {a.registerCta}
          </Button>
        </fieldset>
      </form>
      <p className="mt-4 text-[13px] text-muted">
        {a.terms}{' '}
        <Link to="/terms" className="underline underline-offset-2">
          {he.legal.termsTitle}
        </Link>
        {' · '}
        <Link to="/privacy" className="underline underline-offset-2">
          {he.legal.privacyTitle}
        </Link>
      </p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  return (
    <AuthLayout
      title={a.forgotTitle}
      subtitle={a.forgotBody}
      footer={
        <Link to="/login" className="font-bold underline underline-offset-4">
          {a.loginTitle}
        </Link>
      }
    >
      <NotOpenNotice />
      <form onSubmit={prevent} noValidate>
        <fieldset disabled className="flex flex-col gap-5">
          <EmailField />
          <Button type="submit" size="lg" className="w-full">
            {a.forgotCta}
          </Button>
        </fieldset>
      </form>
    </AuthLayout>
  );
}
