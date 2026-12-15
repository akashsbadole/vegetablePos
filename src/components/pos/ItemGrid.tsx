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
      className="relative flex min-h-[116px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-left shadow-card transition hover:border-slate-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-600 short:min-h-[92px]">
      <div className="flex items-start justify-between gap-1">
        <span className="text-4xl leading-none" aria-hidden="true">{p.emoji}</span>
        <span className="flex flex-col items-end gap-1">
          {cartLabel && <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white">{cartLabel}</span>}
          {isLowStock(p) && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">Low stock</span>}
        </span>
      </div>
      <div>
        <div className="text-[17px] font-bold leading-tight text-slate-900">{p.name}{p.variantLabel && <span className="text-sm font-semibold text-slate-500"> · {p.variantLabel}</span>}</div>
        <div className="mt-0.5 text-2xl font-extrabold tabular-nums tracking-tight">{money(p.rate)}<span className="text-sm font-semibold text-slate-500">/{p.unit}</span></div>
        <span className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${c.badge}`}><span className="h-1.5 w-1.5 rounded-full" style={{ background: c.dot }} aria-hidden="true" />{c.label}</span>
      </div>
    </button>
  );
});

export default function ItemGrid({ products, editMode, cartText, onAdd, onRate }: Props) {
  if (!products.length) return <p className="p-10 text-center text-lg font-semibold text-slate-500">No vegetables match.</p>;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-3 p-3">
      {products.map((p) => {
        const c = CATEGORIES[p.category];
        if (editMode) {
          return (
            <div key={p.id} className="min-h-[120px] rounded-xl border border-slate-200 bg-white p-3 shadow-card">
              <div className="flex items-center gap-2 text-[17px] font-bold leading-tight"><span className="text-3xl" aria-hidden="true">{p.emoji}</span>{p.name}{p.variantLabel && <span className="text-sm text-slate-500">· {p.variantLabel}</span>}</div>
              <label className="mt-2 flex items-center gap-1 rounded-lg bg-white px-2 text-2xl font-extrabold ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
                ₹
                <input type="number" inputMode="decimal" min={0} step="0.5" defaultValue={p.rate / 100} aria-label={`Rate for ${p.name} per ${p.unit}`}
                  onBlur={(e) => { const v = parseFloat(e.target.value); if (v >= 0 && Number.isFinite(v)) onRate(p.id, v); else e.target.value = String(p.rate / 100); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="min-h-[60px] w-full min-w-0 bg-transparent outline-none" />
                <span className="text-sm font-semibold text-slate-500">/{p.unit}</span>
              </label>
            </div>
          );
        }
        return <Tile key={p.id} p={p} cartLabel={cartText[p.id]} onAdd={onAdd} />;
      })}
    </div>
  );
}
