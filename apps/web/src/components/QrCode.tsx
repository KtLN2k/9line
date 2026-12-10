import { encode } from 'uqr';

/** QR code as a crisp SVG (one path), black on white with a quiet zone. */
export function QrCode({ value, size = 192, title }: { value: string; size?: number; title: string }) {
  const { data, size: n } = encode(value, { ecc: 'M', border: 2 });
  let d = '';
  for (let y = 0; y < n; y++) {
    const row = data[y] ?? [];
    for (let x = 0; x < n; x++) if (row[x]) d += `M${x} ${y}h1v1h-1z`;
  }
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      role="img"
      aria-label={title}
      shapeRendering="crispEdges"
      className="rounded-lg bg-white"
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#111" />
    </svg>
  );
}

export function qrSvgString(value: string): string {
  const { data, size: n } = encode(value, { ecc: 'M', border: 4 });
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (data[y]?.[x]) d += `M${x} ${y}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="1024" height="1024" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}
