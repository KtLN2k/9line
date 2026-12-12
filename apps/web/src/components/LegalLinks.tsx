import { he } from '@9line/shared/i18n';
import { Link } from 'react-router';
import { MyBookingsButton } from './MyBookingsLookup';

/** The legal pages and support, at the foot of the customer's own pages (manage link, my bookings). */
export function LegalLinks() {
  const link = 'rounded-sm underline-offset-4 hover:text-ink hover:underline';
  return (
    <footer className="mx-auto max-w-xl px-4 pb-10">
      <nav aria-label={he.footer.legalNav} className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-muted">
        <MyBookingsButton className={link} />
        <Link to="/terms" className={link}>
          {he.footer.terms}
        </Link>
        <Link to="/privacy" className={link}>
          {he.footer.privacy}
        </Link>
        <Link to="/accessibility" className={link}>
          {he.footer.accessibility}
        </Link>
        <Link to="/contact" className={link}>
          {he.footer.contact}
        </Link>
      </nav>
    </footer>
  );
}
