import { escapeHtml } from './security';
import type { AppEnv } from './types';

export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain-text paragraphs; links are rendered as buttons in HTML. */
  lines: string[];
  action?: { label: string; url: string };
}

export function emailConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

function render(msg: EmailMessage): { html: string; text: string } {
  const paragraphs = msg.lines.map((l) => `<p style="margin:0 0 14px">${escapeHtml(l)}</p>`).join('');
  const button = msg.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(msg.action.url)}" style="background:#FF701F;color:#111111;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:10px;display:inline-block">${escapeHtml(msg.action.label)}</a></p>`
    : '';
  const html = `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#F4F4F4;font-family:Heebo,Arial,sans-serif;color:#111111"><div style="max-width:520px;margin:0 auto;padding:32px 20px"><p style="font-size:24px;font-weight:900;margin:0 0 24px"><span style="color:#FF701F">9</span>line</p><div style="background:#FFFFFF;border:1px solid #E5E5E5;border-radius:12px;padding:24px;font-size:16px;line-height:1.6">${paragraphs}${button}</div><p style="font-size:12px;color:#666666;margin-top:16px">נשלח על ידי 9line — ניהול תורים אונליין.</p></div></body></html>`;
  const text = [...msg.lines, msg.action ? `${msg.action.label}: ${msg.action.url}` : '']
    .filter(Boolean)
    .join('\n\n');
  return { html, text };
}

/**
 * Sends through Resend when RESEND_API_KEY and EMAIL_FROM are set. Without them nothing leaves the
 * Worker and the caller is told `not_configured` — no fake "sent" state.
 */
export async function sendEmail(
  env: AppEnv['Bindings'],
  msg: EmailMessage,
): Promise<{ ok: true } | { ok: false; reason: 'not_configured' | 'provider_error' }> {
  if (!emailConfigured(env)) return { ok: false, reason: 'not_configured' };
  const { html, text } = render(msg);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [msg.to], subject: msg.subject, html, text }),
  });
  return res.ok ? { ok: true } : { ok: false, reason: 'provider_error' };
}
