/** What the integrations screen shows. Each state reflects what really works, never a placeholder. */
export type GoogleCalendarState =
  /** 9line itself is missing the Google credentials or the token encryption key. */
  | 'not_configured'
  | 'disconnected'
  /** Account connected, no target calendar chosen yet: nothing is synced. */
  | 'needs_calendar'
  | 'connected'
  /** Google refused access, the calendar is gone, or syncs keep failing. */
  | 'error';

export type GoogleCalendarError = 'reauth_required' | 'calendar_unavailable' | 'sync_failed' | null;

export interface IntegrationsStatus {
  google: {
    state: GoogleCalendarState;
    error: GoogleCalendarError;
    accountEmail: string | null;
    calendarName: string | null;
    lastSyncedAt: number | null;
    /** Sync jobs waiting (including retries). */
    pending: number;
    /** Permissions granted on Google's consent screen. */
    canChoose: boolean;
    canCreate: boolean;
  };
  feed: {
    active: boolean;
    createdAt: number | null;
    lastFetchedAt: number | null;
    /** Events carry customer names, phones and notes (owner's choice; off by default). */
    includeDetails: boolean;
  };
  email: {
    configured: boolean;
  };
}

export interface GoogleCalendarOption {
  id: string;
  summary: string;
  primary: boolean;
}
