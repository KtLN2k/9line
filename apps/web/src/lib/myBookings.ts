import { useEffect, useState } from 'react';
import type { BookingStatus } from '../components/ui';
import { api } from './api';
import { isNativeApp } from './native';

/**
 * The customer's own list of bookings on this device, with no account: what they booked here, or
 * opened from a confirmation link.
 *
 * Each booking's manage link is a bearer link (whoever holds it can see and change the booking), so
 * the links are never kept where a page script can read them: the website's ad pages run Google's
 * scripts in the same origin. The server keeps them in an HttpOnly cookie that only /public/my
 * receives (worker/routes/public.ts), and the "My bookings" page, which never shows ads, reads the
 * list from there. This device keeps only the confirmation code and start time of each booking, for
 * the way back from a business page, and whether this browser asked for a reminder.
 */

export interface MyBooking {
  token: string;
  code: string;
  status: BookingStatus;
  startsAt: number;
  endsAt: number;
  serviceName: string;
  businessName: string;
  slug: string;
  timezone: string;
  /** Still a request (manual approval): waiting, or closed without becoming a booking. */
  request?: 'pending' | 'declined' | 'expired' | 'withdrawn';
}

interface Local {
  code: string;
  startsAt: number;
  /** This browser asked for a reminder before the booking. */
  reminder?: boolean;
}

const KEY = '9line:my-bookings-local';
const CHANGED = '9line:my-bookings-changed';
const MAX = 30;
/** Manage links stop working 30 days after the booking; drop entries a little after that. */
const KEEP_MS = 32 * 86_400_000;

function read(): Local[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - KEEP_MS;
    return list.filter(
      (b): b is Local =>
        !!b &&
        typeof b.code === 'string' &&
        /^[A-Z0-9]{4,12}$/.test(b.code) &&
        typeof b.startsAt === 'number' &&
        b.startsAt > cutoff,
    );
  } catch {
    return [];
  }
}

function write(list: Local[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Storage may be full or off (private browsing); the way back just isn't shown.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function upsert(entry: Local): void {
  const list = read();
  const at = list.findIndex((b) => b.code === entry.code);
  const merged = { ...(at >= 0 ? list[at] : {}), ...entry };
  if (at >= 0) list.splice(at, 1);
  write([merged, ...list]);
}

/** The app has no third-party scripts and sends no cookies with these calls: it keeps no list. */
const kept = () => typeof window !== 'undefined' && !isNativeApp();

/** Keeps one booking on this device: its link with the server, its code and time here. */
export async function keepBooking(token: string, local: { code: string; startsAt: number }): Promise<void> {
  if (!kept()) return;
  // A request has no confirmation code until it is approved; the list on the server still keeps it.
  if (local.code) upsert(local);
  await api('/public/my', { method: 'POST', json: { tokens: [token] } }).catch(() => {});
}

/** Keeps the links that a lookup by phone and code found; the caller reloads the list after. */
export async function keepLinks(tokens: string[]): Promise<void> {
  if (!kept() || tokens.length === 0) return;
  await api('/public/my', { method: 'POST', json: { tokens } });
}

/** The list as it stands now, each booking read fresh. Throws when the server can't be reached. */
export async function loadMyBookings(): Promise<MyBooking[]> {
  if (!kept()) return [];
  const { bookings } = await api<{ bookings: MyBooking[] }>('/public/my');
  const before = new Map(read().map((b) => [b.code, b]));
  write(
    bookings
      .filter((b) => b.code)
      .map((b) => ({ code: b.code, startsAt: b.startsAt, reminder: before.get(b.code)?.reminder })),
  );
  return bookings;
}

export async function forgetBooking(token: string, code: string): Promise<void> {
  await api('/public/my/forget', { method: 'POST', json: { token } });
  write(read().filter((b) => b.code !== code));
}

export function reminderSet(code: string): boolean {
  return read().some((b) => b.code === code && b.reminder);
}

export function markReminder(code: string, startsAt: number, on: boolean): void {
  upsert({ code, startsAt, reminder: on });
}

/** A reminder this browser asked for is still ahead: its push subscription has to stay. */
export function remindersAhead(): boolean {
  const now = Date.now();
  return read().some((b) => b.reminder && b.startsAt > now);
}

/** How many kept bookings are still ahead, kept current when the list changes here or in another tab. */
export function useUpcomingCount(): number {
  const count = () =>
    typeof window === 'undefined' ? 0 : read().filter((b) => b.startsAt > Date.now()).length;
  const [n, setN] = useState(count);
  // biome-ignore lint/correctness/useExhaustiveDependencies: count only reads storage
  useEffect(() => {
    const sync = () => setN(count());
    window.addEventListener(CHANGED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return n;
}
