'use client';
import { useEffect, useRef, useState } from 'react';
import { Delete, PlugZap, X } from 'lucide-react';
import { type Line, amountToQty, lineTotal, money, qtyText } from '@/lib/pos';
import { connectScale, scaleSupported, type ScaleConnection } from '@/lib/scale';

const KG_CHIPS = [{ l: '100g', q: 100 }, { l: '250g', q: 250 }, { l: '500g', q: 500 }, { l: '750g', q: 750 }, { l: '1 kg', q: 1000 }, { l: '2 kg', q: 2000 }, { l: '5 kg', q: 5000 }];
const UNIT_CHIPS = [{ l: '½', q: 500 }, { l: '1', q: 1000 }, { l: '2', q: 2000 }, { l: '3', q: 3000 }, { l: '5', q: 5000 }, { l: '10', q: 10000 }];
const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', '.', '1', '2', '3', '0'];

export default function WeightPad({ line, onQty, onClose, scaleBaud = 9600 }: { line: Line; onQty: (q: number) => void; onClose: () => void; scaleBaud?: number }) {
  const [mode, setMode] = useState<'weight' | 'amount'>('weight');
  const [gUnit, setGUnit] = useState<'g' | 'kg'>('g');
  const [buf, setBuf] = useState('');
  const [scaleStatus, setScaleStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [scaleMsg, setScaleMsg] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const connRef = useRef<ScaleConnection | null>(null);
  const canScale = scaleSupported();
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [line.pid]);
  useEffect(() => setBuf(''), [line.pid, mode, gUnit]);
  useEffect(() => () => {
    const c = connRef.current;
    connRef.current = null;
    if (c) void c.close();
  }, [line.pid]);

  const isKg = line.unit === 'kg';
  const toggleScale = async () => {
    if (scaleStatus === 'connected' || scaleStatus === 'connecting') {
      const c = connRef.current; connRef.current = null;
      if (c) await c.close();
      setScaleStatus('idle'); setScaleMsg('');
      return;
    }
    if (!canScale) return;
    setScaleStatus('connecting'); setScaleMsg(`Opening serial port at ${scaleBaud} baud — choose your scale…`);
    try {
      const conn = await connectScale(scaleBaud, (r) => {
        const kg = (r.grams / 1000).toFixed(3);
        setScaleMsg(`${r.stable ? 'Stable' : 'Stabilising'} · ${kg} kg`);
        if (r.stable && r.grams > 0) {
          const q = Math.min(100000, Math.round(r.grams));
          setBuf(String(+(q / 1000).toFixed(3)));
          onQty(q);
        }
      }, (msg) => { setScaleStatus('error'); setScaleMsg(msg); connRef.current = null; });
      connRef.current = conn;
      setScaleStatus('connected');
      setScaleMsg(`Connected at ${scaleBaud} baud — place item on scale`);
    } catch (e) {
      setScaleStatus('error');
      setScaleMsg(e instanceof Error ? e.message : 'Could not connect scale');
    }
  };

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
      {isKg && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void toggleScale()} disabled={!canScale || scaleStatus === 'connecting'} aria-label="Connect weighing scale" aria-pressed={scaleStatus === 'connected'}
            title={canScale ? `Connect serial weighing scale at ${scaleBaud} baud` : 'Electronic scale needs Chrome/Edge desktop (Web Serial); use keypad or chips instead'}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded border px-3 text-sm font-headline font-semibold transition disabled:opacity-40 ${scaleStatus === 'connected' ? 'border-primary bg-secondary-container text-on-secondary-container' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary'}`}>
            <PlugZap size={16} aria-hidden="true" /> {scaleStatus === 'connected' ? 'Scale on' : scaleStatus === 'connecting' ? 'Connecting…' : 'Scale'}
          </button>
          <span className={`min-w-0 flex-1 text-xs font-medium ${scaleStatus === 'error' ? 'text-error' : 'text-on-surface-variant'}`}>
            {scaleMsg || (canScale ? 'Live electronic scale (grams / kg)' : 'Scale unavailable in this browser — type keys or tap chips')}
          </span>
        </div>
      )}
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
