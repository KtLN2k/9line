import {
  addDays,
  availableStarts,
  combineServices,
  type LocalDate,
  type PublicBusiness,
  type PublicService,
  toIsoDate,
} from '@9line/shared';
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
  /** Manual approval: a request that waits for the owner, open until expiresAt. */
  pending?: boolean;
  expiresAt?: number;
  /** Sandbox confirmation: nothing was sent or stored. */
  sandbox?: boolean;
}

export interface BookingRequest {
  serviceId: string;
  /** Further combinable services in the same visit. */
  addOnIds: string[];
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
    q: { serviceIds: readonly string[]; staffId: string | null; from: LocalDate; days: number },
    signal: AbortSignal,
  ): Promise<DaySlots[]>;
  create(b: PublicBusiness, req: BookingRequest): Promise<CreatedBooking>;
}

const apiBackend: BookingBackend = {
  async weekSlots(b, q, signal) {
    const [serviceId = '', ...addOnIds] = q.serviceIds;
    const qs = new URLSearchParams({
      serviceId,
      ...(addOnIds.length ? { addOnIds: addOnIds.join(',') } : {}),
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
  serviceIds: readonly string[],
  from: LocalDate,
  days: number,
  now: number,
  staffId: string | null = null,
) {
  const service = pickServices(b, serviceIds);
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
    });
    const eligible = staffForVisit(b, serviceIds).filter((s) => !staffId || s.id === staffId);
    const slots = starts
      .map((startsAt) => {
        const staffIds = eligible
          .filter(
            (s) =>
              hash(b.staff.length === 1 ? `${b.slug}:${startsAt}` : `${b.slug}:${s.id}:${startsAt}`) % 4 !==
              0,
          )
          .map((s) => s.id);
        return { startsAt, staffIds };
      })
      .filter((slot) => slot.staffIds.length > 0);
    return { date: iso, slots };
  });
}

const sandboxBackend: BookingBackend = {
  async weekSlots(b, q, signal) {
    await wait(250, signal);
    return sandboxDays(b, q.serviceIds, q.from, q.days, Date.now(), q.staffId);
  },
  async create(b, req) {
    await wait(900);
    const service = pickServices(b, [req.serviceId, ...req.addOnIds]);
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

/** The chosen services as one visit (null when the main one is unknown). */
export function pickServices(b: PublicBusiness, ids: readonly string[]): PublicService | null {
  const list = ids.map((id) => b.services.find((s) => s.id === id));
  if (!list[0]) return null;
  return combineServices(list.filter((s): s is PublicService => !!s));
}

export function bookingBackend(b: PublicBusiness): BookingBackend {
  return b.sandbox ? sandboxBackend : apiBackend;
}

/** Match the server rule: an unrestricted team member can perform every service.
 * An explicit empty list means all their assigned services are currently hidden. */
export function staffForVisit(b: PublicBusiness, ids: readonly string[]) {
  return b.staff.filter(({ serviceIds }) => !serviceIds || ids.every((id) => serviceIds.includes(id)));
}
