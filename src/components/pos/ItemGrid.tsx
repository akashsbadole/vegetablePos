'use client';
import { memo } from 'react';
import { CATEGORIES, MR_LABELS, isLowStock, type Product, type VoiceLang, money } from '@/lib/pos';

interface Props {
  products: Product[]; editMode: boolean; cartText: Record<string, string>; lang?: VoiceLang;
  onAdd: (p: Product) => void; onRate: (id: string, rupees: number) => void;
}

const displayName = (p: Product, lang?: VoiceLang) => (lang === 'mr-IN' ? MR_LABELS[p.name] ?? p.name : p.name);

const Tile = memo(function Tile({ p, cartLabel, lang, onAdd }: { p: Product; cartLabel?: string; lang?: VoiceLang; onAdd: (p: Product) => void }) {
  const c = CATEGORIES[p.category];
  return (
    <button onClick={() => onAdd(p)} aria-label={`${p.name}${p.variantLabel ? `, ${p.variantLabel}` : ''}, ${money(p.rate)} per ${p.unit}${cartLabel ? `, in cart ${cartLabel}` : ''}`}
      className={`relative flex min-h-[88px] flex-col justify-between gap-1 rounded-md p-2 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary short:min-h-[76px] ${cartLabel ? 'border-2 border-primary bg-secondary-container/30' : 'border border-outline-variant bg-surface-container-lowest hover:border-primary hover:bg-surface-container-low'}`}>
      <span className="flex w-full items-start justify-between gap-1">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-surface-container text-base leading-none" aria-hidden="true">{p.emoji}</span>
        <span className="flex flex-col items-end gap-1">
          {cartLabel && <span className="rounded bg-primary px-1.5 py-0.5 font-mono text-[11px] font-medium text-on-primary">{cartLabel}</span>}
          {isLowStock(p) && <span className="rounded-full bg-udhar-container px-1.5 py-0.5 text-[10px] font-bold text-on-udhar-container">Low</span>}
        </span>
      </span>
      <span className="min-w-0">
        <span className="block truncate font-headline text-[13px] font-semibold leading-tight text-on-surface">{displayName(p, lang)}{p.variantLabel && <span className="text-xs font-medium text-on-surface-variant"> · {p.variantLabel}</span>}</span>
        <span className="mt-0.5 flex items-center gap-1.5 font-headline text-[15px] font-bold tabular-nums leading-tight text-on-surface"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.dot }} aria-hidden="true" />{money(p.rate)}<span className="text-xs font-medium text-on-surface-variant">/{p.unit}</span></span>
      </span>
    </button>
  );
});

export default function ItemGrid({ products, editMode, cartText, lang, onAdd, onRate }: Props) {
  if (!products.length) return <p className="p-10 text-center text-base font-medium text-on-surface-variant">No vegetables match.</p>;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {products.map((p) => {
        if (editMode) {
          return (
            <div key={p.id} className="min-h-[92px] rounded-md border border-outline-variant bg-surface-container-lowest p-2">
              <div className="flex items-center gap-2 font-headline text-[13px] font-semibold leading-tight text-on-surface"><span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-surface-container text-base" aria-hidden="true">{p.emoji}</span><span className="truncate">{displayName(p, lang)}{p.variantLabel && <span className="text-xs font-medium text-on-surface-variant">· {p.variantLabel}</span>}</span></div>
              <label className="mt-1.5 flex items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2 text-lg font-bold text-on-surface focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
                ₹
                <input type="number" inputMode="decimal" min={0} step="0.5" defaultValue={p.rate / 100} aria-label={`Rate for ${p.name} per ${p.unit}`}
                  onBlur={(e) => { const v = parseFloat(e.target.value); if (v >= 0 && Number.isFinite(v)) onRate(p.id, v); else e.target.value = String(p.rate / 100); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="min-h-[44px] w-full min-w-0 bg-transparent outline-none" />
                <span className="text-xs font-medium text-on-surface-variant">/{p.unit}</span>
              </label>
            </div>
          );
        }
        return <Tile key={p.id} p={p} cartLabel={cartText[p.id]} lang={lang} onAdd={onAdd} />;
      })}
    </div>
  );
}
