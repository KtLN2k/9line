import { CONTACT_TOPICS, ContactInput, ContactTopic } from '@9line/shared';
import { CheckCircle2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, Field, FormError, Input, Ltr, Select, Textarea } from '../components/ui';
import { ApiFailure, api } from '../lib/api';

export function ContactForm() {
  const [params] = useSearchParams();
  const supplied = ContactTopic.safeParse(params.get('topic'));
  const [selection, setSelection] = useState<keyof typeof CONTACT_TOPICS | null>(null);
  const topic = selection ?? (supplied.success ? supplied.data : 'technical');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ email?: string; message?: string }>({});
  const [ref, setRef] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = ContactInput.safeParse({ topic, email: email.trim(), message });
    if (!parsed.success) {
      setFields({
        email: parsed.error.issues.some((issue) => issue.path[0] === 'email')
          ? 'יש להזין כתובת אימייל תקינה.'
          : undefined,
        message: parsed.error.issues.some((issue) => issue.path[0] === 'message')
          ? 'יש להזין בין 10 ל־2,000 תווים.'
          : undefined,
      });
      setError('יש לבדוק את הפרטים בשדות המסומנים.');
      return;
    }
    setBusy(true);
    setFields({});
    setError(null);
    try {
      const result = await api<{ reference: string }>('/contact', { method: 'POST', json: parsed.data });
      setRef(result.reference);
      setMessage('');
      setEmail('');
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : 'הפנייה לא נקלטה. אפשר לנסות שוב.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="contact-form-title"
      className="min-w-0 rounded-2xl border border-line bg-white p-5 shadow-card sm:p-8"
    >
      <h2 id="contact-form-title" className="text-2xl font-extrabold">
        שליחת פנייה ל־9line
      </h2>
      {ref ? (
        <div role="status" className="mt-5 rounded-xl border border-line bg-paper p-4">
          <p className="flex gap-2 font-bold">
            <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden /> הפנייה התקבלה
          </p>
          <p className="mt-2 break-words text-sm">
            מספר פנייה למעקב: <Ltr>{ref}</Ltr>
          </p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
          <FormError message={error} />
          <Field label="נושא הפנייה">
            {({ id }) => (
              <Select
                id={id}
                value={topic}
                onChange={(event) => setSelection(ContactTopic.parse(event.target.value))}
              >
                {Object.entries(CONTACT_TOPICS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="אימייל לתשובה" error={fields.email}>
            {({ id, invalid, describedBy }) => (
              <Input
                id={id}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                dir="ltr"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="איך אפשר לעזור?"
            error={fields.message}
            hint="אין לצרף סיסמה, פרטי אשראי, מסמך זיהוי, מידע רפואי או קישור פרטי לניהול תור."
          >
            {({ id, invalid, describedBy }) => (
              <Textarea
                id={id}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                required
                rows={6}
                maxLength={2000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            )}
          </Field>
          <p className="text-sm leading-relaxed text-muted">
            הפרטים משמשים את צוות 9line לטיפול בפנייה ולמענה. מסירתם תלויה בבחירתכם; בלי אימייל ותיאור אי אפשר
            לשלוח את הטופס. אפשר לבקש עיון או תיקון דרך טופס זה.{' '}
            <Link to="/privacy" className="font-bold text-accent-ink underline underline-offset-4">
              למדיניות הפרטיות
            </Link>
            .
          </p>
          <div>
            <Button type="submit" size="lg" loading={busy}>
              שליחת פנייה
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
