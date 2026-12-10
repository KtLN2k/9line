import { addDays, availableStarts, type LocalDate, type PublicBusiness, toIsoDate } from '@9line/shared';
import { api } from '../../lib/api';

export interface DaySlots {
  date: string;
  slots: { startsAt: number; staffIds: string[] }[];
}

export interface CreatedBooking {
  booking: {
    id?: string;
    code: string;
    startsAt: number;
    endsAt: number;
    serviceName: string;
    priceAgorot: number;
  };
  manageToken: string | null;
  confirmationEmail?: boolean;
  /** Sandbox confirmation: nothing was sent or stored. */
  sandbox?: boolean;
}

export interface BookingRequest {
  serviceId: string;
  staffId: string | null;
  startsAt: number;
  name: string;
  phone: string;
  email: string | null;
  note: string | null;
  idempotencyKey: string;
}

/**
 * Where the booking flow reads availability and sends bookings. Real businesses use the public
 * API; sandbox pages (the sample page and the landing-page phone demo) run entirely in the
 * browser: no request is made, nothing is stored, no time is held and no message is sent.
 */
export interface BookingBackend {
  weekSlots(
    b: PublicBusiness,
    q: { serviceId: string; staffId: string | null; from: LocalDate; days: number },
    signal: AbortSignal,
  ): Promise<DaySlots[]>;
  create(b: PublicBusiness, req: BookingRequest): Promise<CreatedBooking>;
}

const apiBackend: BookingBackend = {
  async weekSlots(b, q, signal) {
    const qs = new URLSearchParams({
      serviceId: q.serviceId,
      from: toIsoDate(q.from),
      days: String(q.days),
      ...(q.staffId ? { staffId: q.staffId } : {}),
    });
    const r = await api<{ days: DaySlots[] }>(
      `/public/businesses/${encodeURIComponent(b.slug)}/availability?${qs}`,
      { signal },
    );
    return r.days;
  },
  create(b, req) {
    return api<CreatedBooking>(`/public/businesses/${encodeURIComponent(b.slug)}/bookings`, {
      method: 'POST',
      json: { ...req, consent: true },
    });
  },
};

/** Small deterministic hash so the same sample times look "taken" on every visit. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

export const SANDBOX_SLOT_MINUTES = 30;

/** Sandbox availability: the business's opening hours, with about a quarter of the times shown as taken. */
export function sandboxDays(
  b: PublicBusiness,
  serviceId: string,
  from: LocalDate,
  days: number,
  now: number,
) {
  const service = b.services.find((s) => s.id === serviceId);
  if (!service) return [];
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    const iso = toIsoDate(date);
    const starts = availableStarts({
      timeZone: b.timezone,
      date,
      now,
      hours: b.hours,
      exceptions: [],
      busyTicks: new Set(),
      service: { durationMinutes: service.durationMinutes, bufferBeforeMinutes: 0, bufferAfterMinutes: 0 },
      policy: { slotIntervalMinutes: SANDBOX_SLOT_MINUTES, minLeadMinutes: 60, horizonDays: 180 },
    }).filter((ms) => hash(`${b.slug}:${ms}`) % 4 !== 0);
    return { date: iso, slots: starts.map((startsAt) => ({ startsAt, staffIds: b.staff.map((s) => s.id) })) };
  });
}

const sandboxBackend: BookingBackend = {
  async weekSlots(b, q, signal) {
    await wait(250, signal);
    return sandboxDays(b, q.serviceId, q.from, q.days, Date.now());
  },
  async create(b, req) {
    await wait(900);
    const service = b.services.find((s) => s.id === req.serviceId);
    return {
      booking: {
        code: `DEMO${String(hash(req.idempotencyKey) % 10000).padStart(4, '0')}`,
        startsAt: req.startsAt,
        endsAt: req.startsAt + (service?.durationMinutes ?? 30) * 60_000,
        serviceName: service?.name ?? '',
        priceAgorot: service?.priceAgorot ?? 0,
      },
      manageToken: null,
      sandbox: true,
    };
  },
};

export function bookingBackend(b: PublicBusiness): BookingBackend {
  return b.sandbox ? sandboxBackend : apiBackend;
}
