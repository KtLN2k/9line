import { he } from '@9line/shared/i18n';
import { Download, Share, Smartphone } from 'lucide-react';
import { useInstall } from '../lib/pwa';
import { useToast } from '../lib/toast';
import { Button } from './ui';

/**
 * "9line on the home screen", per platform: Chromium gets a real install button,
 * iPhone/iPad get the three Safari steps, other browsers a pointer to their menu.
 */
export function InstallApp({ compact = false }: { compact?: boolean }) {
  const state = useInstall();
  const toast = useToast();
  const t = he.pwa;
  return (
    <div className="flex flex-col gap-3" data-install={state.kind}>
      {!compact && <p className="text-[15px]">{t.installBody}</p>}
      {state.kind === 'installed' && (
        <p className="flex items-center gap-2 text-[15px] font-bold">
          <Smartphone className="size-5 text-accent-ink" aria-hidden />
          {t.installed}
        </p>
      )}
      {state.kind === 'prompt' && (
        <div>
          <Button
            variant="primary"
            onClick={async () => {
              if (await state.install()) toast(t.installDone);
            }}
          >
            <Download className="size-5" aria-hidden />
            {t.installButton}
          </Button>
        </div>
      )}
      {state.kind === 'ios' && (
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
      )}
      {state.kind === 'manual' && <p className="text-[15px] text-muted">{t.manual}</p>}
      {!compact && <p className="text-[13px] text-muted">{t.privacy}</p>}
    </div>
  );
}
