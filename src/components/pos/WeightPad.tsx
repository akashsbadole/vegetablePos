'use client';
import { useEffect, useRef, useState } from 'react';
import { Delete, X } from 'lucide-react';
import { type Line, amountToQty, lineTotal, money, qtyText } from '@/lib/pos';

const KG_CHIPS = [{ l: '100g', q: 100 }, { l: '250g', q: 250 }, { l: '500g', q: 500 }, { l: '750g', q: 750 }, { l: '1 kg', q: 1000 }, { l: '2 kg', q: 2000 }, { l: '5 kg', q: 5000 }];
const UNIT_CHIPS = [{ l: '½', q: 500 }, { l: '1', q: 1000 }, { l: '2', q: 2000 }, { l: '3', q: 3000 }, { l: '5', q: 5000 }, { l: '10', q: 10000 }];
const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', '.', '1', '2', '3', '0'];

export default function WeightPad({ line, onQty, onClose }: { line: Line; onQty: (q: number) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'weight' | 'amount'>('weight');
  const [gUnit, setGUnit] = useState<'g' | 'kg'>('g');
  const [buf, setBuf] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [line.pid]);
  useEffect(() => setBuf(''), [line.pid, mode, gUnit]);

  const isKg = line.unit === 'kg';
  const toQty = (s: string): number => {
    const v = parseFloat(s);
    if (!(v > 0)) return 0;
    if (mode === 'amount') return amountToQty(Math.round(v * 100), line.rate);
    const q = isKg && gUnit === 'g' ? Math.round(v) : Math.round(v * 1000);
    return Math.min(q, 100000);
  };
  const press = (k: string) => {
    let n = buf;
    if (k === '⌫') n = buf.slice(0, -1);
    else if (k === '.') { if (buf.includes('.') || (isKg && gUnit === 'g')) return; n = (buf || '0') + '.'; }
    else { if (buf.length >= 7) return; n = buf === '0' ? k : buf + k; }
    setBuf(n);
    const q = toQty(n);
    if (q > 0) onQty(q);
    // Empty buffer intentionally keeps the last valid qty on the line; the readout below shows the real qty/total, never the typed buffer as money.
  };
  const suffix = mode === 'amount' ? '' : isKg ? gUnit : line.unit;
  const seg = (on: boolean) => `min-h-[48px] flex-1 rounded px-3 text-sm font-headline font-semibold transition ${on ? 'bg-inverse-surface text-inverse-on-surface' : 'border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`;

  return (
    <div ref={root} className="rounded-md border border-outline-variant bg-surface-container-low p-2">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-surface-container text-base" aria-hidden="true">{line.emoji}</span>
        <span className="min-w-0 flex-1 truncate font-headline text-[15px] font-semibold">{line.name}{line.variantLabel && <span className="text-xs font-medium text-on-surface-variant"> · {line.variantLabel}</span>}</span>
        <button onClick={onClose} aria-label="Close pad" className="grid min-h-[44px] min-w-[44px] place-items-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container"><X aria-hidden="true" /></button>
      </div>
      <div className="mb-2 flex gap-2">
        <button className={seg(mode === 'weight')} onClick={() => setMode('weight')} aria-pressed={mode === 'weight'}>⚖ Weight</button>
        <button className={seg(mode === 'amount')} onClick={() => setMode('amount')} aria-pressed={mode === 'amount'}>₹ Amount</button>
        {isKg && mode === 'weight' && (
          <button className="min-h-[48px] rounded bg-hold-container px-4 text-sm font-bold text-on-hold-container" onClick={() => setGUnit(gUnit === 'g' ? 'kg' : 'g')}>{gUnit} ⇄</button>
        )}
      </div>
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
        {(isKg ? KG_CHIPS : UNIT_CHIPS).map((c) => (
          <button key={c.l} onClick={() => { onQty(c.q); setBuf(''); }}
            className={`min-h-[44px] min-w-[60px] shrink-0 rounded border px-3 font-headline text-base font-bold transition ${line.qty === c.q ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary'}`}>{c.l}</button>
        ))}
      </div>
      <div className="mb-2 rounded border border-outline-variant bg-surface-container-lowest px-3 py-1.5">
        <div className="font-headline text-2xl font-bold tabular-nums">{mode === 'amount' ? '₹' : ''}{buf || '0'} <span className="text-base font-medium text-on-surface-variant">{suffix}</span></div>
        <div className="text-sm font-medium text-on-surface-variant">= {qtyText(line)} · {money(lineTotal(line))}</div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {KEYS.map((k) => (
          <button key={k} onClick={() => press(k)} aria-label={k === '⌫' ? 'Backspace' : undefined} className="grid min-h-[52px] short:min-h-[44px] place-items-center rounded border border-outline-variant bg-surface-container-lowest font-headline text-xl font-semibold text-on-surface transition hover:bg-surface-container active:bg-surface-container-high">
            {k === '⌫' ? <Delete aria-hidden="true" /> : k}
          </button>
        ))}
      </div>
    </div>
  );
}
