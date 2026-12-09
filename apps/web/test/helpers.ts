import { env } from 'cloudflare:workers';
import { app } from '../worker/index';

/** Minimal SPA shell, standing in for the built index.html served by the ASSETS binding. */
export const SHELL = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="UTF-8"><title>9line</title><meta name="description" content="default"></head><body><div id="root"></div></body></html>`;

const assets = {
  fetch: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }),
} as unknown as Fetcher;

export function call(path: string, init?: RequestInit, envOverrides: Partial<Env> = {}) {
  return app.fetch(new Request(`http://localhost${path}`, init), { ...env, ASSETS: assets, ...envOverrides });
}
