import { type CalendarEventInput, googleCalendarUrl, outlookCalendarUrl } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarPlus, Mail } from 'lucide-react';
import { siApple, siGooglecalendar } from 'simple-icons';
import { bookingIcsPath, isAppleDevice } from '../../lib/calendarOffer';
import { Heading } from '../business/heading';
import { buttonClass } from '../ui';

const tb = he.booking;

function Mark({ path, hex }: { path: string; hex?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[18px] shrink-0"
      aria-hidden
      fill={hex ? `#${hex}` : 'currentColor'}
    >
      <path d={path} />
    </svg>
  );
}

function onApple(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isAppleDevice(navigator.userAgent, navigator.maxTouchPoints);
}

/**
 * "Add to my calendar" for one booking: Google and Outlook open a prefilled event; Apple (iPhone,
 * iPad, Mac) opens the booking's .ics file, which Safari hands straight to the Calendar app. The
 * Apple button goes first on Apple devices.
 */
export function AddToCalendar({
  event,
  manageToken,
  headingLevel = 3,
}: {
  event: CalendarEventInput;
  /** Needed for the .ics file; without it the Apple button is left out. */
  manageToken: string | null;
  headingLevel?: 2 | 3;
}) {
  const apple = onApple();
  const ics = manageToken ? bookingIcsPath(manageToken) : null;
  const google = (
    <a
      key="google"
      className={buttonClass('secondary', 'md', 'justify-center')}
      href={googleCalendarUrl(event)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Mark path={siGooglecalendar.path} hex={siGooglecalendar.hex} />
      {tb.calendarGoogle}
    </a>
  );
  const appleLink = ics && (
    <a
      key="apple"
      className={buttonClass('secondary', 'md', 'justify-center')}
      href={ics}
      // On Apple devices the file opens in Calendar; elsewhere it is saved for any calendar app.
      download={apple ? undefined : `9line.ics`}
    >
      <Mark path={siApple.path} />
      {tb.calendarApple}
    </a>
  );
  const outlook = (
    <a
      key="outlook"
      className={buttonClass('secondary', 'md', 'justify-center')}
      href={outlookCalendarUrl(event)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Mail className="size-[18px]" aria-hidden />
      Outlook
    </a>
  );
  return (
    <div className="@container">
      <Heading level={headingLevel} className="mb-2 flex items-center gap-2 text-[15px] font-bold">
        <CalendarPlus className="size-5" aria-hidden />
        {tb.addToCalendar}
      </Heading>
      <div className="grid gap-2 @min-[40rem]:grid-cols-3">
        {apple ? [appleLink, google, outlook] : [google, appleLink, outlook]}
      </div>
    </div>
  );
}
