/**
 * Hints that a new account may be a bot or a fake business, for the platform admin's signup list.
 * Heuristics only: they flag rows to look at, they never block anyone by themselves.
 */

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  'dispostable.com',
  'emailnator.com',
  'getnada.com',
  'guerrillamail.com',
  'mailinator.com',
  'maildrop.cc',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.org',
  'tempmail.dev',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
]);

/** Big providers: many signups from them in a day is normal. */
const COMMON_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'icloud.com',
  'me.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'walla.co.il',
  'walla.com',
  'privaterelay.appleid.com',
]);

export type SignupSignal =
  | 'unverified_email'
  | 'disposable_email'
  | 'domain_burst'
  | 'no_business'
  | 'no_services'
  | 'link_in_name';

export interface SignupRow {
  id: string;
  email: string;
  emailVerified: boolean;
  providers: string[];
  createdAt: number;
  businesses: { name: string; services: number }[];
}

const DAY = 86_400_000;

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1).toLowerCase();
}

/** "d•••@gmail.com": enough to tell accounts apart without showing the address. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  return `${email[0]}•••@${email.slice(at + 1).toLowerCase()}`;
}

export function signupSignals(row: SignupRow, all: SignupRow[], now: number): SignupSignal[] {
  const out: SignupSignal[] = [];
  const domain = emailDomain(row.email);
  const passwordOnly = row.providers.every((p) => p === 'email');
  if (!row.emailVerified && passwordOnly) out.push('unverified_email');
  if (DISPOSABLE_DOMAINS.has(domain)) out.push('disposable_email');
  if (!COMMON_DOMAINS.has(domain)) {
    const near = all.filter(
      (o) => emailDomain(o.email) === domain && Math.abs(o.createdAt - row.createdAt) <= DAY,
    ).length;
    if (near >= 5) out.push('domain_burst');
  }
  const settled = now - row.createdAt > DAY;
  if (settled && row.businesses.length === 0) out.push('no_business');
  if (settled && row.businesses.length > 0 && row.businesses.every((b) => b.services === 0))
    out.push('no_services');
  if (row.businesses.some((b) => /https?:|www\.|\.(com|net|ru|xyz|top)\b/i.test(b.name)))
    out.push('link_in_name');
  return out;
}
