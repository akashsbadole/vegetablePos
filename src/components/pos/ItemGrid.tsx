'use client';
import { memo } from 'react';
import { CATEGORIES, isLowStock, type Product, money } from '@/lib/pos';

interface Props {
  products: Product[]; editMode: boolean; cartText: Record<string, string>;
  onAdd: (p: Product) => void; onRate: (id: string, rupees: number) => void;
}

const Tile = memo(function Tile({ p, cartLabel, onAdd }: { p: Product; cartLabel?: string; onAdd: (p: Product) => void }) {
  const c = CATEGORIES[p.category];
  return (
    <button onClick={() => onAdd(p)} aria-label={`${p.name}${p.variantLabel ? `, ${p.variantLabel}` : ''}, ${money(p.rate)} per ${p.unit}${cartLabel ? `, in cart ${cartLabel}` : ''}`}
      className="relative flex min-h-[74px] items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left shadow-card transition hover:border-slate-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600 short:min-h-[64px]">
      <span className="shrink-0 text-[28px] leading-none" aria-hidden="true">{p.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold leading-tight text-slate-900">{p.name}{p.variantLabel && <span className="text-xs font-semibold text-slate-500"> · {p.variantLabel}</span>}</span>
        <span className="flex items-center gap-1.5 text-lg font-extrabold tabular-nums leading-tight"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.dot }} aria-hidden="true" />{money(p.rate)}<span className="text-xs font-semibold text-slate-500">/{p.unit}</span></span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {cartLabel && <span className="rounded-full bg-ink px-1.5 py-0.5 text-[11px] font-bold text-white">{cartLabel}</span>}
        {isLowStock(p) && <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Low</span>}
      </span>
    </button>
  );
});

export default function ItemGrid({ products, editMode, cartText, onAdd, onRate }: Props) {
  if (!products.length) return <p className="p-10 text-center text-lg font-semibold text-slate-500">No vegetables match.</p>;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-2 p-2">
      {products.map((p) => {
        if (editMode) {
          return (
            <div key={p.id} className="min-h-[84px] rounded-lg border border-slate-200 bg-white p-2 shadow-card">
              <div className="flex items-center gap-2 text-[15px] font-bold leading-tight"><span className="text-2xl" aria-hidden="true">{p.emoji}</span><span className="truncate">{p.name}{p.variantLabel && <span className="text-xs text-slate-500">· {p.variantLabel}</span>}</span></div>
              <label className="mt-1.5 flex items-center gap-1 rounded-lg bg-white px-2 text-xl font-extrabold ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
                ₹
                <input type="number" inputMode="decimal" min={0} step="0.5" defaultValue={p.rate / 100} aria-label={`Rate for ${p.name} per ${p.unit}`}
                  onBlur={(e) => { const v = parseFloat(e.target.value); if (v >= 0 && Number.isFinite(v)) onRate(p.id, v); else e.target.value = String(p.rate / 100); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="min-h-[48px] w-full min-w-0 bg-transparent outline-none" />
                <span className="text-xs font-semibold text-slate-500">/{p.unit}</span>
              </label>
            </div>
          );
        }
        return <Tile key={p.id} p={p} cartLabel={cartText[p.id]} onAdd={onAdd} />;
      })}
    </div>
  );
}
