import { Minus, Move, Plus } from 'lucide-react';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button, Dialog } from '../ui';

export interface Aspect {
  label: string;
  /** width / height; null = the photo's own proportions. */
  value: number | null;
}

export interface CropResult {
  blob: Blob;
  width: number;
  height: number;
}

const MAX_BYTES = 600 * 1024;
const VIEW_W = 440;
const MIN_SIDE = 200;

/** Encode as WebP (alpha kept for logos), stepping quality down until it fits the upload limit. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.9, 0.84, 0.76, 0.66, 0.56]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', q));
    if (blob?.type === 'image/webp' && blob.size <= MAX_BYTES) return blob;
    if (blob && blob.type !== 'image/webp') {
      const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
    }
  }
  throw new Error('too_large');
}

/** Reads a chosen file; anything that is not a real JPEG, PNG or WebP image is refused here. */
export async function readImage(file: File): Promise<ImageBitmap> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
  if (file.size > 15 * 1024 * 1024) throw new Error('file_too_big');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('type');
  }
  if (Math.min(bmp.width, bmp.height) < MIN_SIDE) {
    bmp.close();
    throw new Error('too_small');
  }
  return bmp;
}

export const IMAGE_ERRORS: Record<string, string> = {
  type: 'אפשר להעלות רק תמונות JPG, PNG או WebP.',
  file_too_big: 'הקובץ גדול מדי (עד 15MB).',
  too_small: `התמונה קטנה מדי. צריך לפחות ${MIN_SIDE} פיקסלים בכל צד.`,
  too_large: 'לא הצלחנו לכווץ את התמונה מספיק. נסו תמונה אחרת.',
};

/**
 * Crop before upload: choose proportions, drag to frame, zoom. The output keeps the photo's real
 * pixels (never enlarged), capped at `maxSide`, re-encoded without EXIF location data.
 */
export function CropDialog({
  image,
  title,
  aspects,
  round = false,
  maxSide,
  onCancel,
  onDone,
}: {
  image: ImageBitmap | null;
  title: string;
  aspects: Aspect[];
  round?: boolean;
  maxSide: number;
  onCancel: () => void;
  onDone: (r: CropResult) => Promise<void> | void;
}) {
  const [aspectIndex, setAspectIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const imgAspect = image ? image.width / image.height : 1;
  const aspect = aspects[aspectIndex]?.value ?? imgAspect;
  const viewW: number = VIEW_W;
  const viewH = Math.round(viewW / aspect);

  // Image scale that covers the frame at zoom 1.
  const base = image ? Math.max(viewW / image.width, viewH / image.height) : 1;
  const scale = base * zoom;
  const clampPan = useCallback(
    (p: { x: number; y: number }) => {
      if (!image) return p;
      const maxX = Math.max(0, (image.width * scale - viewW) / 2);
      const maxY = Math.max(0, (image.height * scale - viewH) / 2);
      return { x: Math.max(-maxX, Math.min(maxX, p.x)), y: Math.max(-maxY, Math.min(maxY, p.y)) };
    },
    [image, scale, viewH],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset framing when the photo or proportions change
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setError(null);
  }, [image, aspectIndex]);

  /** Source rectangle (in image pixels) currently inside the frame. */
  const source = () => {
    if (!image) return { sx: 0, sy: 0, sw: 1, sh: 1 };
    const sw = viewW / scale;
    const sh = viewH / scale;
    const p = clampPan(pan);
    const sx = image.width / 2 - sw / 2 - p.x / scale;
    const sy = image.height / 2 - sh / 2 - p.y / scale;
    return { sx, sy, sw, sh };
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c || !image) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = viewW * dpr;
    c.height = viewH * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);
    const { sx, sy, sw, sh } = source();
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, c.width, c.height);
  });

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const k = viewW / rect.width;
    setPan(clampPan({ x: d.px + (e.clientX - d.x) * k, y: d.py + (e.clientY - d.y) * k }));
  };

  async function save() {
    if (!image) return;
    setBusy(true);
    setError(null);
    try {
      const { sx, sy, sw, sh } = source();
      const k = Math.min(1, maxSide / Math.max(sw, sh));
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(sw * k));
      out.height = Math.max(1, Math.round(sh * k));
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, sx, sy, sw, sh, 0, 0, out.width, out.height);
      const blob = await encode(out);
      await onDone({ blob, width: out.width, height: out.height });
    } catch (err) {
      const code = (err as Error).message;
      setError(IMAGE_ERRORS[code] ?? 'ההעלאה נכשלה. נסו שוב.');
    } finally {
      setBusy(false);
    }
  }

  const step = (dz: number) => {
    setZoom((z) => Math.max(1, Math.min(4, +(z + dz).toFixed(2))));
    setPan((p) => clampPan(p));
  };

  return (
    <Dialog
      open={!!image}
      onClose={onCancel}
      title={title}
      variant="modal"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            ביטול
          </Button>
          <Button variant="primary" onClick={() => void save()} loading={busy}>
            שמירת התמונה
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {aspects.length > 1 && (
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-[14px] font-bold">פרופורציות</legend>
            {aspects.map((a, i) => (
              <label
                key={a.label}
                className="press inline-flex min-h-10 cursor-pointer items-center rounded-full border border-line px-4 text-[14px] font-bold transition-colors has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="crop-aspect"
                  className="sr-only"
                  checked={i === aspectIndex}
                  onChange={() => setAspectIndex(i)}
                />
                {a.label}
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex justify-center rounded-xl bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-3">
          <canvas
            ref={canvas}
            role="img"
            aria-label="תצוגת החיתוך. גררו כדי למקם, או השתמשו בחיצים."
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => {
              drag.current = null;
            }}
            onKeyDown={(e) => {
              const d = 12;
              const moves: Record<string, [number, number]> = {
                ArrowLeft: [d, 0],
                ArrowRight: [-d, 0],
                ArrowUp: [0, d],
                ArrowDown: [0, -d],
              };
              const m = moves[e.key];
              if (m) {
                e.preventDefault();
                setPan((p) => clampPan({ x: p.x + m[0], y: p.y + m[1] }));
              }
              if (e.key === '+' || e.key === '=') step(0.1);
              if (e.key === '-') step(-0.1);
            }}
            className={`max-w-full cursor-grab touch-none shadow-[0_0_0_1px_rgb(0_0_0/0.15)] active:cursor-grabbing ${round ? 'rounded-full' : 'rounded-md'}`}
            style={{ width: viewW, aspectRatio: `${viewW} / ${viewH}` }}
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => step(-0.2)}
            aria-label="הקטנה"
            className="press flex size-10 items-center justify-center rounded-full border border-line hover:border-ink/40"
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            aria-label="רמת הגדלה"
            onChange={(e) => {
              setZoom(Number(e.target.value));
              setPan((p) => clampPan(p));
            }}
            className="flex-1 accent-ink"
          />
          <button
            type="button"
            onClick={() => step(0.2)}
            aria-label="הגדלה"
            className="press flex size-10 items-center justify-center rounded-full border border-line hover:border-ink/40"
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <Move className="size-4" aria-hidden />
          גררו את התמונה כדי לבחור את האזור. התמונה נשמרת בחדות המקורית, בלי נתוני מיקום.
        </p>
        {error && (
          <p role="alert" className="text-[14px] font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
