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
  const seg = (on: boolean) => `min-h-[48px] flex-1 rounded-xl text-base font-extrabold ${on ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-800'}`;

  return (
    <div ref={root} className="rounded-2xl border-4 border-slate-900 bg-slate-50 p-2">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-2xl">{line.emoji}</span>
        <span className="flex-1 truncate text-lg font-black">{line.name}</span>
        <button onClick={onClose} aria-label="Close pad" className="grid min-h-[48px] min-w-[48px] place-items-center rounded-xl bg-slate-200"><X /></button>
      </div>
      <div className="mb-2 flex gap-2">
        <button className={seg(mode === 'weight')} onClick={() => setMode('weight')}>⚖ Weight</button>
        <button className={seg(mode === 'amount')} onClick={() => setMode('amount')}>₹ Amount</button>
        {isKg && mode === 'weight' && (
          <button className="min-h-[48px] rounded-xl bg-amber-300 px-4 text-base font-extrabold" onClick={() => setGUnit(gUnit === 'g' ? 'kg' : 'g')}>{gUnit} ⇄</button>
        )}
      </div>
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
        {(isKg ? KG_CHIPS : UNIT_CHIPS).map((c) => (
          <button key={c.l} onClick={() => { onQty(c.q); setBuf(''); }}
            className={`min-h-[52px] min-w-[64px] shrink-0 short:min-h-[44px] rounded-xl border-2 px-3 text-lg font-black ${line.qty === c.q ? 'border-green-700 bg-green-600 text-white' : 'border-slate-900 bg-white'}`}>{c.l}</button>
        ))}
      </div>
      <div className="mb-2 rounded-xl bg-white px-3 py-1 ring-2 ring-slate-900">
        <div className="text-3xl font-black tabular-nums">{mode === 'amount' ? '₹' : ''}{buf || '0'} <span className="text-lg text-slate-500">{suffix}</span></div>
        <div className="text-sm font-bold text-slate-600">= {qtyText(line)} · {money(lineTotal(line))}</div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {KEYS.map((k) => (
          <button key={k} onClick={() => press(k)} className="grid min-h-[60px] place-items-center rounded-xl bg-white text-2xl short:min-h-[48px] font-black ring-2 ring-slate-900 active:bg-slate-200">
            {k === '⌫' ? <Delete /> : k}
          </button>
        ))}
      </div>
    </div>
  );
}
