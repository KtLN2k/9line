#!/usr/bin/env node
/**
 * Makes a VAPID key pair for browser notifications (web push) and prints the commands that store it
 * as Worker secrets. Run it on your own computer and paste the values straight into wrangler; the
 * private key is not saved anywhere by this script.
 *
 *   node scripts/vapid-keys.mjs [production|preview]
 *
 * Keep the same pair once owners have turned notifications on: a new pair means every browser has
 * to turn them on again.
 */
import { webcrypto } from 'node:crypto';

const envName = process.argv[2] === 'preview' ? 'preview' : 'production';
const { subtle } = webcrypto;
const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await subtle.exportKey('jwk', pair.privateKey);
const raw = Buffer.from(await subtle.exportKey('raw', pair.publicKey));
const b64url = (buf) => Buffer.from(buf).toString('base64url');

console.log(`VAPID keys for ${envName}. Paste each value when wrangler asks for it.\n`);
console.log(`VAPID_PUBLIC_KEY  = ${b64url(raw)}`);
console.log(`VAPID_PRIVATE_KEY = ${jwk.d}`);
console.log('VAPID_SUBJECT     = mailto:<an address you read, for the push services>\n');
for (const name of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'])
  console.log(`pnpm --filter @9line/web exec wrangler secret put ${name} --env ${envName}`);
