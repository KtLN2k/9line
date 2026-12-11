import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiFailure } from './api';

/** Fired on window when data changed outside the current screen (e.g. a booking added from the tab bar). */
export const DATA_CHANGED = '9line:data-changed';

/** Load data with loading / error / reload states. Stale responses are ignored. */
export function useLoad<T>(loader: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are forwarded by the caller; tick triggers reloads
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    loaderRef.current(ctrl.signal).then(
      (d) => {
        if (!ctrl.signal.aborted) {
          setData(d);
          setLoading(false);
        }
      },
      (err) => {
        if (ctrl.signal.aborted || (err as Error).name === 'AbortError') return;
        setError(err instanceof ApiFailure ? err : new ApiFailure(0, 'INTERNAL', String(err)));
        setLoading(false);
      },
    );
    return () => ctrl.abort();
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Back online: load again, so nothing from before the disconnect stays on screen as current.
  useEffect(() => {
    window.addEventListener('online', reload);
    window.addEventListener(DATA_CHANGED, reload);
    return () => {
      window.removeEventListener('online', reload);
      window.removeEventListener(DATA_CHANGED, reload);
    };
  }, [reload]);
  return { data, error, loading, reload, setData };
}
