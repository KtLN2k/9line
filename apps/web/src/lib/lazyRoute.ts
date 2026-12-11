import type { ComponentType } from 'react';

type OwnerChunk = typeof import('../routes/ownerChunk');

const RELOAD_KEY = '9line:chunk-reload';

/**
 * Loads the owner/admin file. After a new release the old file names are gone, so a tab that was open
 * across a deploy can't fetch them: reload the page once to pick up the new build, instead of an error.
 */
async function loadOwnerChunk(): Promise<OwnerChunk> {
  try {
    const mod = await import('../routes/ownerChunk');
    sessionStorage.removeItem(RELOAD_KEY);
    return mod;
  } catch (err) {
    if (navigator.onLine && !sessionStorage.getItem(RELOAD_KEY)) {
      sessionStorage.setItem(RELOAD_KEY, '1');
      window.location.reload();
      return new Promise<OwnerChunk>(() => {});
    }
    throw err;
  }
}

/** A react-router `lazy` route that renders one component from the owner file. */
export function ownerRoute(
  name: { [K in keyof OwnerChunk]: OwnerChunk[K] extends ComponentType ? K : never }[keyof OwnerChunk],
) {
  return async () => ({ Component: (await loadOwnerChunk())[name] as ComponentType });
}
