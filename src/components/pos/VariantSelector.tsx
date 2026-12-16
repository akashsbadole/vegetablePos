'use client';
import { useState } from 'react';
import { X } from 'lucide-react';
import type { Product, ProductVariant } from '@/lib/pos';
import { Button } from '@/components/ui/primitives';

interface Props {
  product: Product;
  onAdd: (variantLabel: string | undefined, qty: number) => void;
  onClose: () => void;
}

export default function VariantSelector({ product, onAdd, onClose }: Props) {
  const variants = (product.variants ?? []).filter((v) => v.active !== 0);
  const [selected, setSelected] = useState<ProductVariant | null>(variants.length ? variants[0] : null);
  const [qty, setQty] = useState('1000');

  const effectiveRate = (product.rate + (selected?.rateDeltaPaise ?? 0));

  if (!variants.length) { onClose(); return null; }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true" aria-label={`Select variant for ${product.name}`}>
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-ink">{product.name}</h2>
          <Button variant="ghost" className="min-h-[40px] px-2" onClick={onClose} aria-label="Close"><X size={18} /></Button>
        </div>
        <p className="mb-3 text-sm text-slate-500">Choose a size / quality / grade. The rate adjusts automatically.</p>
        <div className="space-y-1.5 mb-4">
          {variants.map((v) => {
            const rate = product.rate + v.rateDeltaPaise;
            const active = selected?.label === v.label;
            return (
              <button key={v.label} onClick={() => setSelected(v)} aria-pressed={active} className={`flex items-center justify-between gap-2 rounded border px-3 py-2.5 text-left transition ${active ? 'border-primary bg-brand-50 text-brand-700' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary'}`}>
                <div>
                  <span className="block font-semibold text-ink">{v.label}</span>
                  {v.packQty && <span className="text-xs text-slate-500">{+(v.packQty / 1000).toFixed(3)} kg pack</span>}
                </div>
                <div className="text-right">
                  <span className="block font-bold tabular-nums text-ink">{money(rate)}/{product.unit}</span>
                  {v.rateDeltaPaise > 0 && <span className="text-xs text-brand-600">+{money(v.rateDeltaPaise)}</span>}
                  {v.rateDeltaPaise < 0 && <span className="text-xs text-rose-600">{money(v.rateDeltaPaise)}</span>}
                </div>
                <span className="ml-2 shrink-0 rounded h-5 w-5 border border-slate-300 flex items-center justify-center text-[10px] font-bold transition ${active ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-400 border-transparent'}" aria-hidden="true">{active ? '✓' : ''}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 mb-4">
          <label className="text-sm font-semibold text-slate-600 shrink-0">Qty</label>
          <input type="number" inputMode="numeric" min={0} step={product.unit === 'kg' ? 250 : 1000} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Quantity" className="min-h-[44px] w-32 rounded border border-outline-variant bg-surface-container-lowest px-2 text-right font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
        </div>
        <div className="mt-2 text-sm font-bold text-right text-ink tabular-nums">Effective: {money(effectiveRate)}/{product.unit}</div>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1" disabled={!selected || qty.trim() === '' || Number(qty) <= 0} onClick={() => { onAdd(selected?.label, Math.max(Number(qty) || 0, 0)); }}>{selected ? `Add ${selected.label}` : 'Add'}</Button>
        </div>
      </div>
    </div>
  );
}

function money(p: number): string {
  return '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
}
