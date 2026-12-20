import { formatPrice, type PublicProduct, parseShekelsToAgorot } from '@9line/shared';
import { ImagePlus, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { CropDialog, IMAGE_ERRORS, readImage } from '../../components/editor/CropDialog';
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  FormError,
  Input,
  Skeleton,
  Textarea,
} from '../../components/ui';
import { api, productPhotoUrl } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { type BusinessBundle, bizPath, useBusiness } from './BusinessContext';
import { describeFailure, PageHeader, Section, Toggle } from './kit';

type Product = PublicProduct & { shown: boolean };

export function ProductsPage() {
  const { bundle } = useBusiness();
  useTitle('מוצרים · 9line');
  return (
    <>
      <PageHeader title="מוצרים" />
      <ProductsEditor key={bundle.business.id} bundle={bundle} />
    </>
  );
}

export function ProductsEditor({ bundle }: { bundle: BusinessBundle }) {
  const path = bizPath(bundle, '/products');
  const { data, loading, error, reload } = useLoad(
    (signal) => api<{ products: Product[] }>(path, { signal }),
    [path],
  );
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const full = (data?.products.length ?? 0) >= 100;
  return (
    <Section
      title="קטלוג המוצרים"
      description="המוצרים והמחירים יופיעו בלשונית נפרדת בעמוד העסק. הרכישה מתבצעת בעסק בלבד."
      actions={
        <Button disabled={full || !data} onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden />
          הוספת מוצר
        </Button>
      }
    >
      {loading && !data && <Skeleton className="h-20 w-full rounded-xl" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {full && <p>הקטלוג מכיל 100 מוצרים. כדי להוסיף מוצר חדש יש להסיר מוצר קיים.</p>}
      {data?.products.length === 0 && (
        <p className="rounded-xl bg-paper p-4 text-sm text-muted">
          כאן יופיעו המוצרים שלך. הלשונית תיפתח ללקוחות עם הצגת המוצר הראשון.
        </p>
      )}
      <ul className="divide-y divide-line">
        {data?.products.map((product) => {
          const src = productPhotoUrl(product);
          return (
            <li key={product.id}>
              <button
                type="button"
                className="tap flex w-full items-center gap-3 rounded-xl py-3 text-start hover:bg-paper"
                onClick={() => setEditing(product)}
              >
                {src ? (
                  <img src={src} loading="lazy" alt="" className="size-14 rounded-xl object-cover" />
                ) : (
                  <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink">
                    <Package aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">{product.name}</strong>
                  <span className="text-sm text-muted">{formatPrice(product.priceAgorot)}</span>
                </span>
                {!product.shown && <Badge>מוסתר</Badge>}
                <Pencil aria-hidden className="me-1 size-4 shrink-0 text-muted" />
              </button>
            </li>
          );
        })}
      </ul>
      {editing && (
        <ProductDialog
          path={path}
          product={editing === 'new' ? null : editing}
          close={() => setEditing(null)}
          reload={reload}
        />
      )}
    </Section>
  );
}

function ProductDialog({
  path,
  product,
  close,
  reload,
}: {
  path: string;
  product: Product | null;
  close: () => void;
  reload: () => void;
}) {
  const [name, setName] = useState(product?.name ?? '');
  const [price, setPrice] = useState(product ? String(product.priceAgorot / 100) : '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [shown, setShown] = useState(product?.shown ?? true);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [photo, setPhoto] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const src = photo === undefined && product ? productPhotoUrl(product) : photo;
  async function pick(file?: File) {
    if (!file) return;
    setError(null);
    try {
      setImage(await readImage(file));
    } catch (e) {
      setError(IMAGE_ERRORS[(e as Error).message] ?? 'לא הצלחנו לפתוח את התמונה.');
    }
  }
  function closeCrop() {
    image?.close();
    setImage(null);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const amount = price.trim().replace(/^(\d+),(\d{1,2})$/, '$1.$2');
    const priceAgorot = /^(?:\d+|\d{1,3},\d{3})(?:\.\d{1,2})?$/.test(amount)
      ? parseShekelsToAgorot(amount)
      : null;
    if (!confirm && (!name.trim() || priceAgorot === null)) {
      setError(!name.trim() ? 'יש להזין שם מוצר.' : 'יש להזין מחיר תקין בשקלים, למשל 49.90');
      return;
    }
    setBusy(true);
    setError(null);
    const url = product ? `${path}/${product.id}` : path;
    try {
      await api(
        url,
        confirm
          ? { method: 'DELETE' }
          : {
              method: product ? 'PATCH' : 'POST',
              json: {
                name,
                description,
                priceAgorot,
                shown,
                photo: photo === undefined ? undefined : (photo?.split(',')[1] ?? null),
              },
            },
      );
      toast(confirm ? 'המוצר נמחק' : 'המוצר נשמר');
      reload();
      close();
    } catch (err) {
      setError(describeFailure(err).form);
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title={confirm ? 'מחיקת מוצר' : product ? 'עריכת מוצר' : 'הוספת מוצר'}
      onClose={() => {
        if (!busy) close();
      }}
      variant="sheet"
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        {confirm ? (
          <p className="wrap-anywhere">למחוק את ״{product?.name}״ מהקטלוג? גם תמונת המוצר תימחק.</p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {src ? (
                <img className="size-20 rounded-2xl object-cover" alt="תמונת המוצר" src={src} />
              ) : (
                <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-paper text-muted">
                  <Package aria-hidden />
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="press flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-4 text-sm font-bold has-focus-visible:outline-2 hover:bg-paper">
                  <ImagePlus className="size-4" aria-hidden />
                  {src ? 'החלפת תמונה' : 'הוספת תמונה'}
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      void pick(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {src && (
                  <Button variant="ghost" onClick={() => setPhoto(null)}>
                    הסרת תמונה
                  </Button>
                )}
              </div>
            </div>
            <Field label="שם המוצר">
              {({ id }) => (
                <Input
                  id={id}
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Field label="מחיר בשקלים">
              {({ id }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  required
                  dir="ltr"
                  className="text-right"
                  placeholder="49.90"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              )}
            </Field>
            <Field label="תיאור המוצר" optional>
              {({ id }) => (
                <Textarea
                  id={id}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              )}
            </Field>
            <Toggle checked={shown} onChange={setShown} label="הצגה בעמוד העסק" />
          </>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="submit" loading={busy} variant={confirm ? 'danger' : 'primary'}>
            {confirm ? 'כן, למחוק' : 'שמירת מוצר'}
          </Button>
          {product && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setError(null);
                setConfirm(!confirm);
              }}
            >
              {!confirm && <Trash2 className="size-4" aria-hidden />}
              {confirm ? 'ביטול' : 'מחיקה'}
            </Button>
          )}
        </div>
      </form>
      <CropDialog
        image={image}
        title="תמונת המוצר"
        aspects={[{ label: '1:1', value: 1 }]}
        maxSide={800}
        onCancel={closeCrop}
        onDone={async ({ blob }) => {
          const url = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          setPhoto(url);
          closeCrop();
        }}
      />
    </Dialog>
  );
}
