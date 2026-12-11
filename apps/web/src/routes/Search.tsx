import type { SearchResult } from '@9line/shared';
import { MapPin, Search as SearchIcon, Store } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AdSlot } from '../components/AdSlot';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { SuggestDialog } from '../components/SuggestDialog';
import {
  Button,
  Container,
  EmptyState,
  ErrorState,
  Field,
  Select,
  Skeleton,
  SkipLink,
} from '../components/ui';
import { ApiFailure, api } from '../lib/api';
import { apiBase } from '../lib/native';
import { useTaxonomy } from '../lib/taxonomy';
import { useTitle } from '../lib/useTitle';

interface Page {
  businesses: SearchResult[];
  page: number;
  hasMore: boolean;
}

const textLink = 'font-bold text-accent-ink underline underline-offset-4';

/**
 * Customer search: pick a category (required), and optionally a service type and an area, from fixed
 * lists. Never free text. Off until the platform admin turns it on; until then the page says so.
 * The choices live in the address, so a search can be shared and the back button works.
 */
export function SearchPage() {
  useTitle('חיפוש עסק · 9line');
  const taxonomy = useTaxonomy();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const serviceType = params.get('serviceType') ?? '';
  const area = params.get('area') ?? '';
  const [suggestOpen, setSuggestOpen] = useState(false);

  // The form's own choices, applied to the address on submit.
  const [draft, setDraft] = useState({ category, serviceType, area });
  useEffect(() => setDraft({ category, serviceType, area }), [category, serviceType, area]);

  const [pages, setPages] = useState<Page[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'more' | 'error' | 'offline'>('idle');
  const enabled = taxonomy.data?.enabled ?? false;

  const load = async (page: number, signal?: AbortSignal) => {
    const q = new URLSearchParams({ category, page: String(page) });
    if (serviceType) q.set('serviceType', serviceType);
    if (area) q.set('area', area);
    setState(page === 1 ? 'loading' : 'more');
    try {
      const res = await api<Page>(`/public/search?${q}`, { signal });
      setPages((prev) => (page === 1 ? [res] : [...prev, res]));
      setState('idle');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setState(err instanceof ApiFailure && err.code === 'OFFLINE' ? 'offline' : 'error');
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: load reads the same three values
  useEffect(() => {
    setPages([]);
    if (!enabled || !category) return;
    const ctrl = new AbortController();
    void load(1, ctrl.signal);
    return () => ctrl.abort();
  }, [enabled, category, serviceType, area]);

  const t = taxonomy.data;
  const typesForDraft = t?.serviceTypes.filter((s) => s.categoryKey === draft.category) ?? [];
  const results = pages.flatMap((p) => p.businesses);
  const last = pages.at(-1);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.category) return;
    const next = new URLSearchParams({ category: draft.category });
    if (draft.serviceType) next.set('serviceType', draft.serviceType);
    if (draft.area) next.set('area', draft.area);
    setParams(next);
  };

  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main" className="min-h-[60vh] bg-paper">
        <div className="border-b border-line bg-white">
          <Container className="py-10 sm:py-14">
            <h1 className="text-[2.2rem] font-black leading-tight tracking-tight sm:text-5xl">חיפוש עסק</h1>
            <p className="mt-3 max-w-[60ch] text-[17px] text-muted">
              בוחרים סוג עסק ואזור, ומקבלים עסקים שאפשר לקבוע אצלם תור אונליין.
            </p>
          </Container>
        </div>
        <Container className="py-8 sm:py-10">
          {taxonomy.loading && <Skeleton className="h-40 w-full rounded-2xl" />}
          {taxonomy.error && (
            <ErrorState
              offline={taxonomy.error.code === 'OFFLINE'}
              message="לא הצלחנו לטעון את החיפוש."
              onRetry={taxonomy.reload}
            />
          )}
          {t && !enabled && (
            <EmptyState
              icon={<SearchIcon className="size-6" aria-hidden />}
              title="החיפוש עוד לא פתוח"
              body="בקרוב יהיה אפשר למצוא כאן עסקים לפי סוג ואזור. עד אז, בעל העסק יכול לשלוח לכם קישור ישיר לעמוד שלו."
            >
              <Link to="/" className={textLink}>
                לעמוד הבית
              </Link>
            </EmptyState>
          )}
          {t && enabled && (
            <>
              <form
                onSubmit={submit}
                aria-label="חיפוש עסק"
                className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
              >
                <Field label="סוג עסק">
                  {({ id }) => (
                    <Select
                      id={id}
                      required
                      value={draft.category}
                      onChange={(e) =>
                        setDraft({ category: e.target.value, serviceType: '', area: draft.area })
                      }
                    >
                      <option value="">בחירה</option>
                      {t.categories.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label="שירות" optional>
                  {({ id }) => (
                    <Select
                      id={id}
                      value={draft.serviceType}
                      disabled={typesForDraft.length === 0}
                      onChange={(e) => setDraft({ ...draft, serviceType: e.target.value })}
                    >
                      <option value="">כל השירותים</option>
                      {typesForDraft.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label="אזור" optional>
                  {({ id }) => (
                    <Select
                      id={id}
                      value={draft.area}
                      onChange={(e) => setDraft({ ...draft, area: e.target.value })}
                    >
                      <option value="">כל הארץ</option>
                      {t.areas.map((a) => (
                        <option key={a.key} value={a.key}>
                          {a.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Button type="submit" variant="dark" disabled={!draft.category}>
                  <SearchIcon className="size-5" aria-hidden />
                  חיפוש
                </Button>
              </form>

              <section aria-label="תוצאות" aria-busy={state === 'loading'} className="mt-8">
                {!category && <p className="text-[15px] text-muted">בוחרים סוג עסק כדי לראות תוצאות.</p>}
                {category && state === 'loading' && (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-24 w-full rounded-2xl" />
                    <Skeleton className="h-24 w-full rounded-2xl" />
                  </div>
                )}
                {(state === 'error' || state === 'offline') && (
                  <ErrorState
                    offline={state === 'offline'}
                    message="החיפוש לא נטען."
                    onRetry={() => void load(results.length ? (last?.page ?? 0) + 1 : 1)}
                  />
                )}
                {category && state !== 'loading' && pages.length > 0 && results.length === 0 && (
                  <EmptyState
                    icon={<Store className="size-6" aria-hidden />}
                    title="לא נמצאו עסקים"
                    body="אפשר לנסות אזור אחר, או לחפש בלי לבחור שירות."
                  />
                )}
                {results.length > 0 && (
                  <>
                    <p className="mb-3 text-[14px] text-muted" aria-live="polite">
                      {last?.hasMore ? `יותר מ־${results.length} עסקים` : `${results.length} עסקים`}
                    </p>
                    <ul className="flex flex-col gap-3">
                      {results.map((r) => (
                        <li key={r.slug}>
                          <ResultCard result={r} />
                        </li>
                      ))}
                    </ul>
                    {last?.hasMore && (
                      <div className="mt-5 flex justify-center">
                        <Button
                          variant="secondary"
                          loading={state === 'more'}
                          onClick={() => void load((last?.page ?? 1) + 1)}
                        >
                          עוד תוצאות
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Away from booking: under the results, never between them. Off unless the admin turns it on. */}
              {results.length > 0 && (
                <AdSlot placement="search_results" category={category} className="mt-10" />
              )}

              <p className="mt-10 text-[15px]">
                לא מצאתם את סוג העסק או השירות?{' '}
                <button type="button" className={textLink} onClick={() => setSuggestOpen(true)}>
                  הצעה להוספה
                </button>
              </p>
              <SuggestDialog
                open={suggestOpen}
                onClose={() => setSuggestOpen(false)}
                categories={t.categories}
                initialCategoryKey={category || undefined}
              />
            </>
          )}
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}

function ResultCard({ result: r }: { result: SearchResult }) {
  const place = [r.city, r.area].filter(Boolean).join(' · ');
  return (
    <Link
      to={`/b/${r.slug}`}
      className="flex items-start gap-4 rounded-2xl border border-line bg-white p-4 transition-colors hover:border-ink/40"
    >
      {r.logoUrl ? (
        <img
          src={`${apiBase()}${r.logoUrl}`}
          alt=""
          className="size-14 shrink-0 rounded-full bg-paper object-cover"
        />
      ) : (
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-paper text-lg font-black">
          {r.name.slice(0, 1)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] font-extrabold">{r.name}</h2>
        <p className="text-[14px] text-muted">
          {r.categoryLabel}
          {place && (
            <>
              {' · '}
              <MapPin className="inline size-3.5 align-[-2px]" aria-hidden /> {place}
            </>
          )}
        </p>
        {r.serviceTypes.length > 0 && <p className="mt-1 text-[14px]">{r.serviceTypes.join(', ')}</p>}
        {r.description && <p className="mt-1 line-clamp-2 text-[14px] text-muted">{r.description}</p>}
      </div>
    </Link>
  );
}
