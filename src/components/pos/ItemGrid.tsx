'use client';
import { memo } from 'react';
import { CATEGORIES, type Product, money } from '@/lib/pos';

interface Props {
  products: Product[]; editMode: boolean; cartText: Record<string, string>;
  onAdd: (p: Product) => void; onRate: (id: string, rupees: number) => void;
}

const Tile = memo(function Tile({ p, cartLabel, onAdd }: { p: Product; cartLabel?: string; onAdd: (p: Product) => void }) {
  const c = CATEGORIES[p.category];
  return (
    <button onClick={() => onAdd(p)} aria-label={`${p.name}${p.variantLabel ? `, ${p.variantLabel}` : ''}, ${money(p.rate)} per ${p.unit}${cartLabel ? `, in cart ${cartLabel}` : ''}`}
      className={`relative flex min-h-[116px] flex-col short:min-h-[92px] justify-between rounded-2xl border-4 p-2 text-left transition active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-900 ${c.tile}`}>
      <div className="flex items-start justify-between">
        <span className="text-4xl leading-none" aria-hidden="true">{p.emoji}</span>
        {cartLabel && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-black text-white">{cartLabel}</span>}
      </div>
      <div>
        <div className="text-lg font-extrabold leading-tight">{p.name}{p.variantLabel && <span className="text-sm text-slate-600"> · {p.variantLabel}</span>}</div>
        <div className="text-2xl font-black tabular-nums">{money(p.rate)}<span className="text-sm font-bold text-slate-600">/{p.unit}</span></div>
        <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${c.badge}`}>{c.label}</span>
      </div>
    </button>
  );
});

export default function ItemGrid({ products, editMode, cartText, onAdd, onRate }: Props) {
  if (!products.length) return <p className="p-10 text-center text-xl font-bold text-slate-500">No vegetables match.</p>;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-3 p-3">
      {products.map((p) => {
        const c = CATEGORIES[p.category];
        if (editMode) {
          return (
            <div key={p.id} className={`min-h-[120px] rounded-2xl border-4 p-2 ${c.tile}`}>
              <div className="flex items-center gap-2 text-lg font-extrabold leading-tight"><span className="text-3xl" aria-hidden="true">{p.emoji}</span>{p.name}{p.variantLabel && <span className="text-sm text-slate-600">· {p.variantLabel}</span>}</div>
              <label className="mt-2 flex items-center gap-1 rounded-xl bg-white px-2 text-2xl font-black ring-2 ring-slate-900 focus-within:ring-4">
                ₹
                <input type="number" inputMode="decimal" min={0} step="0.5" defaultValue={p.rate / 100} aria-label={`Rate for ${p.name} per ${p.unit}`}
                  onBlur={(e) => { const v = parseFloat(e.target.value); if (v >= 0 && Number.isFinite(v)) onRate(p.id, v); else e.target.value = String(p.rate / 100); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="min-h-[60px] w-full min-w-0 bg-transparent outline-none" />
                <span className="text-sm font-bold text-slate-500">/{p.unit}</span>
              </label>
            </div>
          );
        }
        return <Tile key={p.id} p={p} cartLabel={cartText[p.id]} onAdd={onAdd} />;
      })}
    </div>
  );
}
