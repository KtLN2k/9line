import type { PageTheme } from '@9line/shared';
import { createContext, type ReactNode, useContext } from 'react';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/useLoad';

export interface OwnerBusiness {
  id: string;
  slug: string;
  name: string;
  category: string;
  /** The search category: one of the eight built-in ones, or one the platform admin added. */
  categoryKey: string;
  searchListed: boolean;
  area: string | null;
  timezone: string;
  status: 'draft' | 'published' | 'suspended' | 'closed';
  bookingEnabled: boolean;
  onboardingStep: number;
  slotIntervalMinutes: number;
  minLeadMinutes: number;
  horizonDays: number;
  cancelWindowMinutes: number;
  approvalRequired?: boolean;
  publishedAt: number | null;
  suspendedReason: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  whatsapp: string | null;
  publicEmail: string | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  website: string | null;
  cancellationPolicy: string | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  pageAccent: string | null;
  pageTheme: PageTheme;
  role: 'business_owner' | 'staff';
}

export interface OwnerMedia {
  id: string;
  kind: 'logo' | 'cover' | 'gallery';
  alt: string;
  width: number | null;
  height: number | null;
  /** Gallery photo shown on the public page. */
  shown: boolean;
}

export interface BusinessBundle {
  business: OwnerBusiness;
  media: OwnerMedia[];
  notificationSettings: {
    emailNewBooking: boolean;
    emailCanceled: boolean;
    emailRescheduled: boolean;
    reminderHours: number;
  };
  staff: { id: string; displayName: string; isActive: boolean; photoVersion: number | null }[];
}

interface Ctx {
  bundle: BusinessBundle;
  reload: () => void;
}

const BusinessCtx = createContext<Ctx | null>(null);

export function useBusinessLoader(businessId: string | null) {
  return useLoad<BusinessBundle | null>(
    (signal) => (businessId ? api<BusinessBundle>(`/biz/${businessId}`, { signal }) : Promise.resolve(null)),
    [businessId],
  );
}

export function BusinessProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <BusinessCtx.Provider value={value}>{children}</BusinessCtx.Provider>;
}

export function useBusiness(): Ctx {
  const ctx = useContext(BusinessCtx);
  if (!ctx) throw new Error('useBusiness outside BusinessProvider');
  return ctx;
}

/** Shorthand for `/biz/:id` + path. */
export function bizPath(bundle: BusinessBundle, path = ''): string {
  return `/biz/${bundle.business.id}${path}`;
}
