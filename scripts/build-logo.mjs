// Generates the 9line wordmark SVGs as outlined paths (no font dependency at runtime).
// Font: Heebo 900 (SIL OFL 1.1) from @fontsource/heebo. Run: node scripts/build-logo.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import opentype from 'opentype.js';

const fontPath = new URL(
  '../apps/web/node_modules/@fontsource/heebo/files/heebo-latin-900-normal.woff',
  import.meta.url,
);
const buf = readFileSync(fontPath);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

const TEAL = '#23777C';
const LIGHT_TEAL = '#59B1B4';
const SIZE = 100;
const TRACKING = -0.055 * SIZE; // tight editorial tracking

function layout(text) {
  let x = 0;
  const glyphs = [];
  for (const ch of text) {
    const g = font.charToGlyph(ch);
    glyphs.push({ ch, path: g.getPath(x, 0, SIZE), x });
    x += (g.advanceWidth / font.unitsPerEm) * SIZE + TRACKING;
  }
  return glyphs;
}

function bbox(paths) {
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const p of paths) {
    const b = p.getBoundingBox();
    x1 = Math.min(x1, b.x1);
    y1 = Math.min(y1, b.y1);
    x2 = Math.max(x2, b.x2);
    y2 = Math.max(y2, b.y2);
  }
  return { x1, y1, x2, y2 };
}

function wordmark(letters, accent) {
  const glyphs = layout('9line');
  const b = bbox(glyphs.map((g) => g.path));
  const pad = 2;
  const w = b.x2 - b.x1 + pad * 2;
  const h = b.y2 - b.y1 + pad * 2;
  const tx = -b.x1 + pad;
  const ty = -b.y1 + pad;
  const nine = glyphs[0].path.toPathData(2);
  const rest = glyphs
    .slice(1)
    .map((g) => g.path.toPathData(2))
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="9line"><title>9line</title><g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)})"><path fill="${accent}" d="${nine}"/><path fill="${letters}" d="${rest}"/></g></svg>\n`;
}

function favicon() {
  const g = font.charToGlyph('9').getPath(0, 0, 100);
  const b = g.getBoundingBox();
  const s = 46 / (b.y2 - b.y1);
  const gw = (b.x2 - b.x1) * s;
  const tx = (64 - gw) / 2 - b.x1 * s;
  const ty = 9 - b.y1 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><title>9line</title><rect width="64" height="64" rx="14" fill="#0B202B"/><path fill="${LIGHT_TEAL}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})" d="${g.toPathData(2)}"/></svg>\n`;
}

const out = [
  new URL('../apps/web/public/brand/', import.meta.url),
  new URL('../assets/brand/v2/', import.meta.url),
];
for (const dir of out) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('9line-on-light.svg', dir), wordmark('#0B202B', TEAL));
  writeFileSync(new URL('9line-on-dark.svg', dir), wordmark('#FFFFFF', LIGHT_TEAL));
  writeFileSync(new URL('9line-favicon.svg', dir), favicon());
}
writeFileSync(new URL('../apps/web/public/favicon.svg', import.meta.url), favicon());
console.log('logos written');
