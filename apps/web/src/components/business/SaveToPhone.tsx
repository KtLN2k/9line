import { he } from '@9line/shared/i18n';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isNativeApp } from '../../lib/native';
import { isStandalone, useInstall } from '../../lib/pwa';
import { Button, Dialog } from '../ui';

const t = he.pwa.savePage;
const fill = (s: string, name: string) => s.replace('{name}', name);

function isIosChrome() {
  return /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
}

/** How to put this business page on the home screen: the browser's prompt, or the iPhone steps. */
export function SavePageSheet({ open, onClose, name }: { open: boolean; onClose: () => void; name: string }) {
  const state = useInstall();
  const [done, setDone] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={t.title} variant="sheet" size="sm">
      <div className="flex flex-col gap-4 pb-2" data-save-page={state.kind}>
        <p className="text-[15px]">{fill(t.body, name)}</p>
        {(state.kind === 'installed' || done) && (
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <Smartphone className="size-5 text-accent-ink" aria-hidden />
            {done ? t.done : t.installed}
          </p>
        )}
        {state.kind === 'prompt' && !done && (
          <div>
            <Button
              variant="dark"
              onClick={async () => {
                if (await state.install()) {
                  setDone(true);
                }
              }}
            >
              <Download className="size-5" aria-hidden />
              {t.button}
            </Button>
          </div>
        )}
        {state.kind === 'ios' &&
          (isIosChrome() ? (
            <p className="text-[15px]">{t.iosOtherBrowser}</p>
          ) : (
            <ol className="flex list-decimal flex-col gap-1.5 ps-5 text-[15px]">
              {t.iosSteps.map((s) => {
                const [before, after] = s.split('{share}');
                return (
                  <li key={s}>
                    {before}
                    {after !== undefined && (
                      <>
                        <Share
                          role="img"
                          className="inline size-4 align-[-2px] text-accent-ink"
                          aria-label="(ריבוע עם חץ למעלה)"
                        />
                        {after}
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          ))}
        {state.kind === 'manual' && <p className="text-[15px] text-muted">{t.manual}</p>}
      </div>
    </Dialog>
  );
}

const seenKey = (slug: string) => `9line:save-prompt:${slug}`;

function wasSeen(slug: string) {
  try {
    return localStorage.getItem(seenKey(slug)) !== null;
  } catch {
    return true;
  }
}

export function markSavePromptSeen(slug: string) {
  try {
    localStorage.setItem(seenKey(slug), String(Date.now()));
  } catch {
    // Private mode: the card simply comes back next visit.
  }
}

/** Seconds on the page before the card appears, so it never greets someone on arrival. */
const DELAY_MS = 10_000;

/**
 * A small card above the phone tab bar that offers to save this business page to the home
 * screen. Phones only, once per business: closing it, or opening the steps, keeps it away for good
 * on this device. Never while a booking is open, never in the app or an installed page.
 */
export function SavePrompt({
  slug,
  name,
  paused,
  onOpen,
}: {
  slug: string;
  name: string;
  /** True while the booking sheet (or any sheet) is open: the card waits and stays hidden. */
  paused: boolean;
  onOpen: () => void;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (show || paused) return;
    if (isNativeApp() || isStandalone() || wasSeen(slug)) return;
    // Automated browsers (the end-to-end tests) see it only when a test asks for it.
    if (navigator.webdriver && document.documentElement.dataset.testSavePrompt === undefined) return;
    if (!window.matchMedia('(max-width: 767.98px)').matches) return;
    const id = setTimeout(() => setShow(true), DELAY_MS);
    return () => clearTimeout(id);
  }, [slug, paused, show]);
  if (!show || paused) return null;
  const close = () => {
    markSavePromptSeen(slug);
    setShow(false);
  };
  return (
    <section
      aria-label={fill(t.promptTitle, name)}
      data-save-prompt=""
      className="save-prompt fixed inset-x-3 z-20 mx-auto flex max-w-sm items-start gap-3 rounded-2xl border border-line bg-white p-3.5 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.35)] md:hidden"
    >
      <Smartphone className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold">{fill(t.promptTitle, name)}</p>
        <p className="mt-0.5 text-[13.5px] text-muted">{t.promptBody}</p>
        <button
          type="button"
          className="mt-2 rounded-md text-[14px] font-bold text-accent-ink underline underline-offset-4"
          onClick={() => {
            close();
            onOpen();
          }}
        >
          {t.promptOpen}
        </button>
      </div>
      <button
        type="button"
        className="-m-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted"
        aria-label={t.promptClose}
        onClick={close}
      >
        <X className="size-5" aria-hidden />
      </button>
    </section>
  );
}
