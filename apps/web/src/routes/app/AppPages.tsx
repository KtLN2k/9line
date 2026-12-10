import { he } from '@9line/shared/i18n';
import { CalendarDays, Info, Plus } from 'lucide-react';
import { useLocation } from 'react-router';
import { Button, EmptyState } from '../../components/ui';
import { useTitle } from '../../lib/useTitle';
import { APP_NAV } from './AppLayout';

/** Phase 2A: the shell is real, the data is not wired yet. Say so plainly. */
function PreviewNotice() {
  return (
    <p
      role="note"
      className="mb-6 flex items-start gap-2 rounded-[var(--radius-card)] border border-line bg-white p-3 text-[14px]"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-accent-hover" aria-hidden />
      {he.app.previewNotice}
    </p>
  );
}

function PageHeader({ title, eyebrow }: { title: string; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-[15px] text-muted">{eyebrow}</p>}
        <h1 className="text-[2rem] leading-tight font-black tracking-tight">{title}</h1>
      </div>
      <div className="flex flex-col items-end gap-1">
        <Button variant="dark" disabled aria-describedby="new-booking-hint">
          <Plus className="size-5" aria-hidden />
          {he.app.newBooking}
        </Button>
        <span id="new-booking-hint" className="text-[13px] text-muted">
          {he.app.newBookingUnavailable}
        </span>
      </div>
    </div>
  );
}

export function AppOverview() {
  useTitle(`${he.app.nav.overview} · 9line`);
  const today = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
  return (
    <>
      <PreviewNotice />
      <PageHeader title={he.app.nav.overview} eyebrow={today} />
      <EmptyState
        title={he.app.emptyTitle}
        body={he.app.emptyBody}
        icon={<CalendarDays className="size-6" aria-hidden />}
      />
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
      <PageHeader title={label} />
      <EmptyState
        title={he.app.sectionComingTitle(label)}
        body={he.app.sectionComingBody}
        icon={item ? <item.Icon className="size-6" aria-hidden /> : undefined}
      />
    </>
  );
}
