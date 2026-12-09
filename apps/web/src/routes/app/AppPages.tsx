import { he } from '@9line/shared/i18n';
import { Info, Plus } from 'lucide-react';
import { useLocation } from 'react-router';
import { Button, EmptyState } from '../../components/ui';
import { useTitle } from '../../lib/useTitle';
import { APP_NAV } from './AppLayout';

function PreviewNotice() {
  return (
    <p
      role="note"
      className="mb-6 flex items-start gap-2 rounded-[var(--radius-card)] border border-line bg-white p-3 text-[14px]"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      {he.app.previewNotice}
    </p>
  );
}

export function AppToday() {
  useTitle(`${he.app.nav.today} · 9line`);
  const today = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  return (
    <>
      <PreviewNotice />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[15px] text-muted">{today}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">{he.app.nav.today}</h1>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button disabled aria-describedby="new-booking-hint">
            <Plus className="size-5" aria-hidden />
            {he.app.newBooking}
          </Button>
          <span id="new-booking-hint" className="text-[13px] text-muted">
            {he.app.newBookingUnavailable}
          </span>
        </div>
      </div>
      <EmptyState title={he.app.emptyTitle} body={he.app.emptyBody} />
    </>
  );
}

export function AppSection() {
  const { pathname } = useLocation();
  const item = APP_NAV.find((i) => i.to === pathname);
  const label = item?.label ?? '';
  useTitle(`${label} · 9line`);
  return (
    <>
      <PreviewNotice />
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{label}</h1>
      <EmptyState title={he.app.sectionComingTitle(label)} body={he.app.sectionComingBody} />
    </>
  );
}
