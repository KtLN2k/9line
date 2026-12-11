import { escapeHtml } from './security';
import type { AppEnv } from './types';

/** One email, before layout. Every template in email-templates.ts produces this shape. */
export interface EmailContent {
  subject: string;
  /** Inbox preview line (hidden in the body). */
  preheader: string;
  heading: string;
  paragraphs: string[];
  /** Label/value rows, e.g. service, date, time, address. */
  details?: { label: string; value: string }[];
  action?: { label: string; url: string };
  /** Secondary links in a row under the button (e.g. add to calendar, change, cancel). */
  links?: { label: string; url: string }[];
  /** Smaller text under the button. */
  notes?: string[];
  /** Why the recipient got this email. */
  footer: string;
}

export interface EmailMessage extends EmailContent {
  to: string;
  replyTo?: string | null;
  /** Resend de-duplicates sends with the same key for 24 hours (safe retries). */
  idempotencyKey?: string;
}

export function emailConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

const INK = '#111111';
const ORANGE = '#FF701F';
/** The deeper action orange: white text on it passes WCAG AA (4.6:1), like the site's buttons. */
const CTA = '#CC4A0A';
const MUTED = '#5C5C5C';
const LINE = '#E5E5E5';
const PAPER = '#F4F4F4';
const FONT = "'IBM Plex Sans Hebrew', 'Segoe UI', Arial, Helvetica, sans-serif";

/**
 * Hebrew, right-to-left, table layout with inline styles: the subset email clients (Gmail, Outlook,
 * Apple Mail) render the same. No remote images or tracking pixels: the logo is text.
 */
export function renderEmail(c: EmailContent): { html: string; text: string } {
  const e = escapeHtml;
  const p = (t: string) =>
    `<p style="margin:0 0 14px;font-size:16px;line-height:1.65;color:${INK};text-align:right">${e(t)}</p>`;
  const details = c.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;border-collapse:collapse;background:${PAPER};border-radius:12px">${c.details
        .map(
          (d, i) =>
            `<tr><td style="padding:12px 16px;${i ? `border-top:1px solid ${LINE};` : ''}font-size:14px;color:${MUTED};text-align:right;white-space:nowrap;width:1%">${e(d.label)}</td><td style="padding:12px 16px;${i ? `border-top:1px solid ${LINE};` : ''}font-size:15px;font-weight:700;color:${INK};text-align:right">${e(d.value)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const button = c.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:10px;background:${CTA}"><a href="${e(c.action.url)}" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px">${e(c.action.label)}</a></td></tr></table>`
    : '';
  const links = c.links?.length
    ? `<p style="margin:-8px 0 20px;font-size:15px;line-height:2;text-align:right">${c.links
        .map(
          (l) =>
            `<a href="${e(l.url)}" style="color:${INK};font-weight:700;text-decoration:underline">${e(l.label)}</a>`,
        )
        .join(`<span style="color:${LINE}">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`)}</p>`
    : '';
  const notes = (c.notes ?? [])
    .map(
      (n) =>
        `<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:${MUTED};text-align:right">${e(n)}</p>`,
    )
    .join('');
  const html = `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(c.subject)}</title></head>
<body style="margin:0;padding:0;background:${PAPER};font-family:${FONT};direction:rtl">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px" dir="rtl">
<tr><td style="background:${INK};border-radius:16px 16px 0 0;padding:20px 24px;text-align:right">
<span style="font-family:${FONT};font-size:26px;font-weight:900;letter-spacing:-0.5px;color:#FFFFFF" dir="ltr"><span style="color:${ORANGE}">9</span>line</span>
</td></tr>
<tr><td style="background:#FFFFFF;border:1px solid ${LINE};border-top:0;border-radius:0 0 16px 16px;padding:28px 24px 12px;text-align:right">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:800;color:${INK};text-align:right"><span style="color:${ORANGE};font-weight:800">/</span>&nbsp;${e(c.heading)}</h1>
${c.paragraphs.map(p).join('')}${details}${button}${links}${notes}
</td></tr>
<tr><td style="padding:18px 8px;text-align:right">
<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:${MUTED}">${e(c.footer)}</p>
<p style="margin:0;font-size:12px;color:${MUTED}">9line · ניהול תורים אונליין, בחינם</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    c.heading,
    '',
    ...c.paragraphs,
    ...(c.details?.length ? ['', ...c.details.map((d) => `${d.label}: ${d.value}`)] : []),
    ...(c.action ? ['', `${c.action.label}: ${c.action.url}`] : []),
    ...(c.links ?? []).map((l) => `${l.label}: ${l.url}`),
    ...(c.notes?.length ? ['', ...c.notes] : []),
    '',
    '—',
    c.footer,
    '9line',
  ].join('\n');
  return { html, text };
}

export type SendResult =
  | { ok: true }
  | { ok: false; reason: 'not_configured' | 'provider_error' | 'rejected' };

/**
 * Sends through Resend when RESEND_API_KEY and EMAIL_FROM are set. Without them nothing leaves the
 * Worker and the caller is told `not_configured`: no fake "sent" state.
 * 4xx (bad address, unverified domain) is `rejected` and not retried; 429/5xx/network are retried.
 */
export async function sendEmail(env: AppEnv['Bindings'], msg: EmailMessage): Promise<SendResult> {
  if (!emailConfigured(env)) return { ok: false, reason: 'not_configured' };
  const { html, text } = renderEmail(msg);
  let res: Response;
  try {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
        ...(msg.idempotencyKey ? { 'idempotency-key': msg.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [msg.to],
        subject: msg.subject,
        html,
        text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
      }),
    });
  } catch {
    return { ok: false, reason: 'provider_error' };
  }
  if (res.ok) return { ok: true };
  if (res.status === 429 || res.status >= 500) return { ok: false, reason: 'provider_error' };
  return { ok: false, reason: 'rejected' };
}
