import { useEffect, useState } from 'react';
import type { BookingStatus } from '../components/ui';
import { api } from './api';
import { isNativeApp } from './native';

/**
 * The customer's own list of bookings on this device, with no account: what they booked here, or
 * opened from a confirmation link.
 *
 * Each booking's manage link is a bearer link (whoever holds it can see and change the booking), so
 * the links live in an HttpOnly cookie. Only the private /my document can read the list
 * from the server using its view key. Local storage keeps only start times for the shortcut
 * back from a business page.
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

const KEY = '9line:my-bookings-local';
const CHANGED = '9line:my-bookings-changed';
const MAX = 30;
/** Manage links stop working 30 days after the booking; drop entries a little after that. */
const KEEP_MS = 32 * 86_400_000;

function read(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - KEEP_MS;
    return list.filter((startsAt): startsAt is number => Number.isFinite(startsAt) && startsAt > cutoff);
  } catch {
    return [];
  }
}

function write(list: number[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Storage may be full or off (private browsing); the way back just isn't shown.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The app has no third-party scripts and sends no cookies with these calls: it keeps no list. */
const kept = () => typeof window !== 'undefined' && !isNativeApp();

/** Keeps one booking on this device: its link with the server and its start time here. */
export async function keepBooking(token: string, startsAt: number): Promise<void> {
  if (!kept()) return;
  try {
    await api('/public/my', { method: 'POST', json: { tokens: [token] } });
    write([...new Set([startsAt, ...read()])]);
  } catch {
    // Saving the shortcut is optional. The user's booking is already confirmed.
  }
}

/** Keeps the links that a lookup by phone and code found; the caller reloads the list after. */
export async function keepLinks(tokens: string[]): Promise<void> {
  if (!kept() || tokens.length === 0) return;
  await api('/public/my', { method: 'POST', json: { tokens } });
}

/** The router needs a full navigation to receive the private document and its view key. */
export function hasMyBookingsDocument(): boolean {
  return document.querySelector('meta[name="9line-my-view"]') !== null;
}

export interface MyBookingsList {
  bookings: MyBooking[];
  /** Whether a code by SMS can find every booking made with a phone number (Twilio is set up). */
  phoneLookup: boolean;
}

/** The list as it stands now, with current booking details from the server. */
export async function loadMyBookings(): Promise<MyBookingsList> {
  if (!kept()) return { bookings: [], phoneLookup: false };
  const view = document.querySelector<HTMLMetaElement>('meta[name="9line-my-view"]')?.content;
  if (!view) throw new Error('Missing private bookings document');
  const { bookings, phoneLookup } = await api<{ bookings: MyBooking[]; phoneLookup?: boolean }>(
    '/public/my',
    { headers: { 'X-9line-My-View': view } },
  );
  write(bookings.map(({ startsAt }) => startsAt));
  return { bookings, phoneLookup: phoneLookup === true };
}

/** Texts a one-time code to the phone; the answer is the same whether or not it has bookings. */
export async function sendPhoneCode(phone: string): Promise<void> {
  await api('/public/my/phone/start', { method: 'POST', json: { phone } });
}

/** With the right code, every booking made with the phone joins the list here; returns how many. */
export async function verifyPhoneCode(phone: string, code: string): Promise<number> {
  const { found } = await api<{ found: number }>('/public/my/phone/verify', {
    method: 'POST',
    json: { phone, code },
  });
  return found;
}

export async function forgetBooking(token: string, startsAt: number): Promise<void> {
  await api('/public/my/forget', { method: 'POST', json: { token } });
  write(read().filter((time) => time !== startsAt));
}

/** Whether a kept booking is still ahead, kept current when the list changes here or in another tab. */
export function useHasUpcomingBooking(): boolean {
  const hasUpcoming = () => typeof window !== 'undefined' && read().some((time) => time > Date.now());
  const [upcoming, setUpcoming] = useState(hasUpcoming);
  // biome-ignore lint/correctness/useExhaustiveDependencies: hasUpcoming only reads storage
  useEffect(() => {
    const sync = () => setUpcoming(hasUpcoming());
    window.addEventListener(CHANGED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return upcoming;
}
