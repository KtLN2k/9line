import { he } from '@9line/shared/i18n';
import { Wifi, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOnline } from '../lib/pwa';

/**
 * Says plainly when the connection is gone: what is on screen was loaded before and may
 * be out of date, and nothing can be saved. When it is back, lists reload by themselves
 * (useLoad listens for `online`), and this says so for a moment.
 */
export function OfflineBanner() {
  const online = useOnline();
  const was = useRef(online);
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (online && !was.current) {
      setBack(true);
      const t = setTimeout(() => setBack(false), 3500);
      was.current = online;
      return () => clearTimeout(t);
    }
    was.current = online;
  }, [online]);
  const t = he.pwa;
  // A live region that is always there (and empty while online), so the change is announced.
  return (
    <div aria-live="polite">
      {(!online || back) && (
        <div className="offline-banner fixed inset-x-0 top-0 z-[60] flex items-start justify-center gap-2 bg-ink px-4 py-2.5 text-[14px] text-white shadow-lg">
          {online ? (
            <>
              <Wifi className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
              <span className="font-bold">{t.backOnline}</span>
            </>
          ) : (
            <>
              <WifiOff className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
              <span>
                <span className="font-bold">{t.offlineTitle}</span> {t.offlineBody}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
