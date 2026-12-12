import { suggestSlug, validateSlug } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Check, Copy, Download, ExternalLink, MessageCircle, Share2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { QrCode, qrSvgString } from '../../components/QrCode';
import { Button, buttonClass, Field, FormError, Ltr } from '../../components/ui';
import { api } from '../../lib/api';
import { isNativeApp, shareNative, siteOrigin } from '../../lib/native';
import { useToast } from '../../lib/toast';
import { type BusinessBundle, bizPath } from './BusinessContext';
import { describeFailure, fieldMessage } from './kit';

const tp = he.onboarding.publish;

export function publicUrl(slug: string): string {
  return `${siteOrigin()}/b/${slug}`;
}

/** Link sharing: copy, WhatsApp, QR (on-screen + SVG download for print). */
export function ShareLink({ slug }: { slug: string }) {
  const toast = useToast();
  const url = publicUrl(slug);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast(he.booking.copied);
    } catch {
      toast('לא הצלחנו להעתיק. סמנו את הקישור והעתיקו ידנית.', 'error');
    }
  }
  const native = isNativeApp();
  const canShare = native || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  async function share() {
    if (native) {
      await shareNative('לקביעת תור', url);
      return;
    }
    try {
      await navigator.share({ title: 'לקביעת תור', url });
    } catch {
      // Closed by the user: nothing to do.
    }
  }
  function downloadQr() {
    const blob = new Blob([qrSvgString(url)], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `9line-${slug}-qr.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    // Laid out by its own width: it sits in wide pages and in the narrow overview column alike.
    <div className="@container">
      <div className="flex flex-col gap-4 @md:flex-row @md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-[14px] font-bold">{tp.share}</p>
          <div className="flex min-h-12 items-center gap-2 rounded-[var(--radius-control)] border border-line bg-paper px-3">
            <Ltr className="min-w-0 flex-1 truncate text-[15px] font-medium">{url}</Ltr>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void copy()}>
              <Copy className="size-4" aria-hidden />
              {tp.copy}
            </Button>
            {canShare && (
              <Button variant="secondary" onClick={() => void share()}>
                <Share2 className="size-4" aria-hidden />
                שיתוף
              </Button>
            )}
            <a
              className={buttonClass('secondary')}
              href={`https://wa.me/?text=${encodeURIComponent(`לקביעת תור: ${url}`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="size-4" aria-hidden />
              {tp.whatsapp}
            </a>
            <a className={buttonClass('ghost')} href={`/b/${slug}`} target="_blank" rel="noopener">
              <ExternalLink className="size-4" aria-hidden />
              {he.app.overview.viewPage}
            </a>
          </div>
        </div>
        <div className="flex flex-col items-center gap-2 rounded-xl border border-line p-3">
          <QrCode value={url} size={144} title={`${tp.qr}: ${url}`} />
          <Button variant="ghost" size="sm" onClick={downloadQr}>
            <Download className="size-4" aria-hidden />
            {tp.qr}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function PublishPanel({
  bundle,
  onPublished,
  renderActions,
}: {
  bundle: BusinessBundle;
  onPublished: () => void;
  /** Draw the publish button elsewhere (the setup wizard's bottom bar), tied to this form by id. */
  renderActions?: (form: { busy: boolean; ready: boolean; formId: string; label: string }) => ReactNode;
}) {
  const formId = useId();
  const b = bundle.business;
  const toast = useToast();
  // A new business gets a valid address suggested from its name (Hebrew is spelled in Latin).
  const suggested = b.slug.startsWith('biz-') ? suggestSlug(b.name) : null;
  const [slug, setSlug] = useState(suggested ?? b.slug);
  // While the owner has not typed, a taken suggestion moves on to name-2, name-3 …
  const [edited, setEdited] = useState(!suggested);
  const [attempt, setAttempt] = useState(1);
  const [status, setStatus] = useState<{ ok: boolean; error?: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const local = validateSlug(slug);
    if (!local.ok) {
      setStatus({ ok: false, error: local.error });
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ ok: boolean; error?: string }>(bizPath(bundle, `/slug-check?slug=${encodeURIComponent(slug)}`), {
        signal: ctrl.signal,
      }).then(
        (r) => {
          if (!r.ok && r.error === 'taken' && !edited && suggested && attempt < 9) {
            const next = attempt + 1;
            setAttempt(next);
            setSlug(`${suggested.slice(0, 37)}-${next}`);
            return;
          }
          setStatus(r);
        },
        () => {},
      );
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [slug, bundle, edited, suggested, attempt]);

  async function publish(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setMissing([]);
    setBusy(true);
    try {
      await api(bizPath(bundle, '/publish'), { method: 'POST', json: { slug } });
      toast(tp.published);
      onPublished();
    } catch (err) {
      const d = describeFailure(err);
      const fields = (err as { fields?: Record<string, string> }).fields ?? {};
      const m: string[] = [];
      if (fields.services) m.push('צריך לפחות שירות פעיל אחד.');
      if (fields.hours) m.push('צריך להגדיר שעות פעילות.');
      setMissing(m);
      setFormError(fields.slug ? (fieldMessage(fields.slug) ?? d.form) : d.form);
    } finally {
      setBusy(false);
    }
  }

  const slugError = status && !status.ok ? fieldMessage(status.error) : null;
  const label = b.status === 'published' ? 'עדכון הכתובת' : tp.publish;
  return (
    <form id={formId} onSubmit={publish} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      {missing.length > 0 && (
        <ul className="list-inside list-disc text-[14px] text-danger">
          {missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <Field label={tp.slug} hint={tp.slugHint} error={slug ? slugError : null}>
        {({ id, describedBy, invalid }) => (
          <div
            dir="ltr"
            className="flex items-stretch overflow-hidden rounded-[var(--radius-control)] border border-field/70 focus-within:border-ink focus-within:ring-3 focus-within:ring-accent/60"
          >
            <span className="flex items-center bg-paper px-3 text-[14px] text-muted">9line…/b/</span>
            <input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={slug}
              onChange={(e) => {
                setEdited(true);
                setSlug(e.target.value.toLowerCase());
              }}
              className="min-h-12 min-w-0 flex-1 px-3 text-[16px] outline-none"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={40}
            />
            {status?.ok && (
              <span className="flex items-center px-3 text-success" title="הכתובת פנויה">
                <Check className="size-5" aria-label="הכתובת פנויה" />
              </span>
            )}
          </div>
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {!renderActions && (
          <Button type="submit" size="lg" loading={busy} disabled={!status?.ok}>
            {label}
          </Button>
        )}
        <a
          href={`/b/${b.slug}?preview=1`}
          target="_blank"
          rel="noopener"
          className={buttonClass('secondary', 'lg')}
        >
          <ExternalLink className="size-4" aria-hidden />
          {tp.preview}
        </a>
      </div>
      {b.status !== 'published' && (
        <p className="text-[13px] text-muted">התצוגה המקדימה זמינה רק לך עד הפרסום.</p>
      )}
      {renderActions?.({ busy, ready: !!status?.ok, formId, label })}
    </form>
  );
}
