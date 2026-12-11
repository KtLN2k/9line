import { SuggestionInput } from '@9line/shared';
import { type FormEvent, useState } from 'react';
import { api } from '../lib/api';
import { describeFailure } from '../routes/app/kit';
import { Button, Dialog, Field, FormError, Input, Select, Textarea } from './ui';

/**
 * Suggest a category or service type that is missing from the fixed lists. Goes to the platform
 * admin's suggestions tab; nothing is added until the admin accepts it.
 */
export function SuggestDialog({
  open,
  onClose,
  categories,
  initialCategoryKey,
}: {
  open: boolean;
  onClose: () => void;
  categories: { key: string; label: string }[];
  initialCategoryKey?: string;
}) {
  const [kind, setKind] = useState<'category' | 'service_type'>('category');
  const [categoryKey, setCategoryKey] = useState(initialCategoryKey ?? '');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  function close() {
    setSent(false);
    setLabel('');
    setNote('');
    setFormError(null);
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = SuggestionInput.safeParse({
      kind,
      categoryKey: kind === 'service_type' ? categoryKey || null : null,
      label,
      note,
      website,
    });
    if (!parsed.success || (kind === 'service_type' && !categoryKey)) {
      setFormError('צריך שם של שתי אותיות לפחות, ולסוג שירות גם קטגוריה.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api('/public/suggestions', { method: 'POST', json: parsed.data });
      setSent(true);
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="הצעה לקטגוריה או לסוג שירות"
      variant="modal"
      size="sm"
      footer={
        sent ? (
          <Button onClick={close}>סגירה</Button>
        ) : (
          <>
            <Button type="submit" form="suggest-form" variant="primary" loading={busy}>
              שליחה
            </Button>
            <Button variant="ghost" onClick={close}>
              ביטול
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <p>תודה! ההצעה הגיעה אלינו, ונוסיף אותה לרשימה אם היא מתאימה.</p>
      ) : (
        <form id="suggest-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormError message={formError} />
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 text-[15px] font-bold">מה חסר?</legend>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="suggest-kind"
                checked={kind === 'category'}
                onChange={() => setKind('category')}
              />
              סוג עסק (קטגוריה)
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="suggest-kind"
                checked={kind === 'service_type'}
                onChange={() => setKind('service_type')}
              />
              סוג שירות
            </label>
          </fieldset>
          {kind === 'service_type' && (
            <Field label="באיזו קטגוריה">
              {({ id }) => (
                <Select id={id} value={categoryKey} onChange={(e) => setCategoryKey(e.target.value)}>
                  <option value="">בחירה…</option>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label={kind === 'category' ? 'שם סוג העסק' : 'שם השירות'}>
            {({ id }) => (
              <Input id={id} maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />
            )}
          </Field>
          <Field label="הערה" optional>
            {({ id }) => (
              <Textarea
                id={id}
                rows={2}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          {/* Left empty by people; bots tend to fill it. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="hidden"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
          <p className="text-[13px] text-muted">בלי פרטים אישיים, בבקשה. אנחנו לא עונים להצעות אחת אחת.</p>
        </form>
      )}
    </Dialog>
  );
}
