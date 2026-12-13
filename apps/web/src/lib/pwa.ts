import { useEffect, useState, useSyncExternalStore } from 'react';
import { isNativeApp } from './native';

/** Chromium's install prompt event (not in the DOM typings). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: { event: BeforeInstallPromptEvent; manifest: string | null } | null = null;
const currentManifest = () => document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const l of listeners) l();
};

/** A Chromium install prompt only belongs to the document manifest that produced it. */
export function discardInstallPrompt() {
  if (deferred && deferred.manifest !== currentManifest()) {
    deferred = null;
    notify();
  }
}

/**
 * Registers the service worker (production builds only, never inside an embed) and keeps
 * the browser's install prompt for a later button press. Called once, before the app renders,
 * so an early `beforeinstallprompt` is not missed.
 */
export function setupPwa() {
  // The iOS/Android app is already installed and bundles its files: no service worker, no prompt.
  if (typeof window === 'undefined' || isNativeApp()) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = { event: e as BeforeInstallPromptEvent, manifest: currentManifest() };
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
  const embedded = window.top !== window.self;
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !embedded) {
    registering = new Promise((resolve) => {
      const register = () => navigator.serviceWorker.register('/sw.js').then(resolve, () => resolve(null));
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    });
  }
}

let registering: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);

/**
 * The first registration, which waits for the page's load event. Anything that needs the service
 * worker on a first visit (browser notifications) waits for this instead of finding none yet.
 */
export function serviceWorkerRegistering(): Promise<ServiceWorkerRegistration | null> {
  return registering;
}

export function isStandalone() {
  return (
    isNativeApp() ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export type InstallState =
  /** Already running from the home screen. */
  | { kind: 'installed' }
  /** Chromium (Android, desktop): a real install prompt is available. */
  | { kind: 'prompt'; install: () => Promise<boolean> }
  /** iPhone/iPad: Safari has no prompt; the owner adds it from the share menu. */
  | { kind: 'ios' }
  /** Anything else: the browser's own menu, if it supports it. */
  | { kind: 'manual' };

async function install() {
  discardInstallPrompt();
  const e = deferred?.event;
  if (!e) return false;
  deferred = null;
  notify();
  await e.prompt();
  return (await e.userChoice).outcome === 'accepted';
}

export function useInstall(): InstallState {
  const has = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => deferred !== null && deferred.manifest === currentManifest(),
    () => false,
  );
  if (isStandalone()) return { kind: 'installed' };
  if (has) return { kind: 'prompt', install };
  if (isIos()) return { kind: 'ios' };
  return { kind: 'manual' };
}

/** True while the browser reports a connection. */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
