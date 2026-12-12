import { useEffect, useState } from 'react';

/**
 * The customer's own list of bookings, kept on this device only (no account): what they booked
 * here, or opened from a confirmation link. Each entry holds the booking's manage link token, so
 * the list opens the same page the email does.
 */

export interface SavedBooking {
  token: string;
  slug: string;
  businessName: string;
  serviceName: string;
  startsAt: number;
  savedAt: number;
  /** This browser asked for a reminder before the booking. */
  reminder?: boolean;
}

const KEY = '9line:my-bookings';
const CHANGED = '9line:my-bookings-changed';
const MAX = 30;
/** Manage links stop working 30 days after the booking; drop entries a little after that. */
const KEEP_MS = 32 * 86_400_000;

function read(): SavedBooking[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - KEEP_MS;
    return list.filter(
      (b): b is SavedBooking =>
        !!b &&
        typeof b.token === 'string' &&
        /^[A-Za-z0-9_-]{20,100}$/.test(b.token) &&
        typeof b.startsAt === 'number' &&
        b.startsAt > cutoff,
    );
  } catch {
    return [];
  }
}

function write(list: SavedBooking[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Storage may be full or off (private browsing); the list then just isn't kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function savedBookings(): SavedBooking[] {
  return read().sort((a, b) => a.startsAt - b.startsAt);
}

/** Adds or refreshes one booking (by its link token), newest kept first when the list is full. */
export function saveBooking(entry: Omit<SavedBooking, 'savedAt'> & { savedAt?: number }): void {
  const list = read();
  const at = list.findIndex((b) => b.token === entry.token);
  const merged: SavedBooking = {
    ...(at >= 0 ? list[at] : {}),
    ...entry,
    savedAt: entry.savedAt ?? Date.now(),
  };
  if (at >= 0) list.splice(at, 1);
  write([merged, ...list].sort((a, b) => b.savedAt - a.savedAt));
}

export function updateSaved(token: string, patch: Partial<Omit<SavedBooking, 'token'>>): void {
  const list = read();
  const at = list.findIndex((b) => b.token === token);
  if (at < 0) return;
  list[at] = { ...(list[at] as SavedBooking), ...patch };
  write(list);
}

export function forgetBooking(token: string): void {
  write(read().filter((b) => b.token !== token));
}

/** The list, kept current when it changes here or in another tab. */
export function useSavedBookings(): SavedBooking[] {
  const [list, setList] = useState<SavedBooking[]>(() =>
    typeof window === 'undefined' ? [] : savedBookings(),
  );
  useEffect(() => {
    const sync = () => setList(savedBookings());
    window.addEventListener(CHANGED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return list;
}
