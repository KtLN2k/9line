import { he } from '@9line/shared/i18n';
import {
  Clock,
  ExternalLink,
  FileText,
  type LucideIcon,
  Package,
  Plug,
  Scissors,
  Settings,
  Share2,
  UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Dialog, LinkButton } from '../../components/ui';
import { ChevronForward } from '../../components/ui/DirIcons';
import { useTitle } from '../../lib/useTitle';
import { useBusiness } from './BusinessContext';
import { PageHeader } from './kit';
import { ShareLink } from './publish';

const tm = he.app.myBusiness;

const ROWS: { to: string; key: keyof typeof tm.rows; Icon: LucideIcon }[] = [
  { to: '/app/page', key: 'page', Icon: FileText },
  { to: '/app/services', key: 'services', Icon: Scissors },
  { to: '/app/products', key: 'products', Icon: Package },
  { to: '/app/availability', key: 'availability', Icon: Clock },
  { to: '/app/team', key: 'team', Icon: UsersRound },
  { to: '/app/settings', key: 'settings', Icon: Settings },
  { to: '/app/integrations', key: 'integrations', Icon: Plug },
];

/** Paths that belong to "my business" (the bottom bar highlights the hub for them). */
export const MY_BUSINESS_PATHS = ['/app/business', ...ROWS.map((r) => r.to)];

/** Phone hub for everything about the business itself; desktop reaches the same screens from the sidebar. */
const TONES = [
  'bg-accent-soft text-accent-ink',
  'bg-pink-soft text-pink',
  'bg-[#fff1dc] text-warning',
  'bg-[#e7f6ee] text-success',
];

export function MyBusinessPage() {
  const { bundle } = useBusiness();
  const biz = bundle.business;
  const [sharing, setSharing] = useState(false);
  useTitle(`${tm.title} · 9line`);
  const published = biz.status === 'published';
  return (
    <>
      <PageHeader title={tm.title} eyebrow={tm.intro} />
      <div className="mx-auto flex max-w-2xl flex-col gap-5">
        <section className="hero-card flex flex-col gap-4 rounded-[var(--radius-card)] p-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-[21px] font-extrabold">{biz.name}</p>
            <Badge tone={published ? 'success' : biz.status === 'suspended' ? 'danger' : 'neutral'}>
              {tm.status[biz.status]}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {published ? (
              <Button variant="inverse" className="text-accent-ink" onClick={() => setSharing(true)}>
                <Share2 className="size-4" aria-hidden />
                {he.app.overview.sharePage}
              </Button>
            ) : (
              <LinkButton to="/onboarding" variant="inverse" className="text-accent-ink">
                {he.app.overview.finishSetup}
              </LinkButton>
            )}
            <a
              href={`/b/${biz.slug}${published ? '' : '?preview=1'}`}
              target="_blank"
              rel="noopener"
              className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/40 bg-white/10 px-4 text-[15px] font-semibold text-white hover:bg-white/20"
            >
              <ExternalLink className="size-4" aria-hidden />
              {published ? he.app.overview.viewPage : he.onboarding.publish.preview}
            </a>
          </div>
        </section>

        <nav aria-label={tm.title}>
          <ul className="flex flex-col gap-2.5">
            {ROWS.map(({ to, key, Icon }, i) => {
              const [title, body] = tm.rows[key];
              return (
                <li key={to}>
                  <Link
                    to={to}
                    className="tap flex min-h-[4.5rem] items-center gap-3 rounded-[1.25rem] bg-white px-4 py-3 shadow-card hover:bg-accent-soft/50"
                  >
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${TONES[i % TONES.length]}`}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{title}</span>
                      <span className="block truncate text-[14px] text-muted">{body}</span>
                    </span>
                    <ChevronForward className="size-5 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <Dialog
        open={sharing}
        onClose={() => setSharing(false)}
        title={he.app.overview.sharePage}
        variant="sheet"
      >
        <ShareLink slug={biz.slug} />
      </Dialog>
    </>
  );
}
