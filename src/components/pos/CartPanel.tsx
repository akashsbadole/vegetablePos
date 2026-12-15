'use client';
import { useEffect, useState } from 'react';
import { toDataURL } from 'qrcode';
import { ArrowLeft, Banknote, BookOpen, Check, ChevronDown, ChevronUp, Pause, Play, ShoppingBasket, Smartphone, Trash2, Volume2, X } from 'lucide-react';
import { type Held, type Line, type PayMode, type Settings, lineTotal, money, qtyText, roundTotal, sumLines } from '@/lib/pos';
import WeightPad from './WeightPad';

type Extra = { tendered?: number | null; name?: string; phone?: string };

interface Props {
  lines: Line[]; selected: string | null; onSelect: (pid: string | null) => void;
  onQty: (pid: string, q: number) => void; onRemove: (pid: string) => void; onClear: () => void;
  held: Held[]; onHold: () => void; onResume: (h: Held) => void;
  nextToken: number; settings: Settings; onCheckout: (m: PayMode, e: Extra) => void;
  open: boolean; setOpen: (v: boolean) => void; onSpeakTotal: () => void; checkoutBusy?: boolean;
}

function PayPanel({ mode, total, settings, busy, onBack, onConfirm }: { mode: PayMode; total: number; settings: Settings; busy?: boolean; onBack: () => void; onConfirm: (e: Extra) => void }) {
  const [tendered, setTendered] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (mode !== 'upi' || !settings.upiId) return;
    const url = `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.shopName)}&am=${(total / 100).toFixed(2)}&cu=INR`;
    toDataURL(url, { width: 240, margin: 1 }).then(setQr).catch(() => setQr(''));
  }, [mode, settings.upiId, settings.shopName, total]);

  const change = tendered === null ? null : tendered - total;
  const confirmCls = 'sticky bottom-0 z-10 mt-2 flex min-h-[64px] w-full items-center justify-center gap-2 rounded-2xl bg-green-600 text-xl font-black text-white active:bg-green-700 disabled:bg-slate-300';
  return (
    <div>
      <button onClick={onBack} className="mb-1 flex min-h-[44px] items-center gap-1 font-bold text-slate-600"><ArrowLeft size={18} /> Back · {mode.toUpperCase()} {money(total)}</button>
      {mode === 'cash' && (
        <>
          <div className="grid grid-cols-5 gap-1.5">
            {[50, 100, 200, 500].map((d) => (
              <button key={d} onClick={() => setTendered(d * 100)} className={`min-h-[60px] rounded-xl text-xl font-black ring-2 ring-slate-900 ${tendered === d * 100 ? 'bg-slate-900 text-white' : 'bg-white'}`}>₹{d}</button>
            ))}
            <button onClick={() => setTendered(total)} className={`min-h-[60px] rounded-xl text-base font-black ring-2 ring-slate-900 ${tendered === total ? 'bg-slate-900 text-white' : 'bg-white'}`}>Exact</button>
          </div>
          <input type="number" inputMode="numeric" min={0} placeholder="Other amount received ₹" onChange={(e) => { const v = parseFloat(e.target.value); setTendered(v > 0 ? Math.round(v * 100) : null); }}
            className="mt-1.5 min-h-[52px] w-full rounded-xl px-3 text-lg font-bold ring-2 ring-slate-400" />
          {change !== null && (
            <div className={`mt-1.5 rounded-xl p-2 text-center text-2xl font-black ${change >= 0 ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'}`}>
              {change >= 0 ? `Return ${money(change)}` : `Short ${money(-change)}`}
            </div>
          )}
          <button className={confirmCls} disabled={busy || (change !== null && change < 0)} onClick={() => onConfirm({ tendered: tendered ?? total })}><Check /> CONFIRM CASH {money(total)}</button>
        </>
      )}
      {mode === 'upi' && (
        <>
          <div className="grid place-items-center rounded-xl bg-white p-2 ring-2 ring-slate-900">
            {qr ? <img src={qr} alt="UPI QR" className="h-40 w-40 short:h-28 short:w-28" /> : <p className="py-4 text-center text-sm font-bold text-slate-500">{settings.upiId ? 'Generating QR…' : 'Add your UPI ID in Summary → Settings to show a QR. You can still confirm payment below.'}</p>}
            {qr && <p className="text-sm font-bold">Scan to pay {money(total)}</p>}
          </div>
          <button className={confirmCls} disabled={busy} onClick={() => onConfirm({})}><Check /> PAYMENT RECEIVED</button>
        </>
      )}
      {mode === 'udhar' && (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name *" autoFocus className="min-h-[56px] w-full rounded-xl px-3 text-lg font-bold ring-2 ring-slate-900" />
          <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))} inputMode="tel" placeholder="Phone (optional)" className="mt-1.5 min-h-[56px] w-full rounded-xl px-3 text-lg font-bold ring-2 ring-slate-400" />
          <button className={confirmCls} disabled={busy || !name.trim()} onClick={() => onConfirm({ name: name.trim(), phone })}><Check /> SAVE UDHAR {money(total)}</button>
        </>
      )}
    </div>
  );
}

export default function CartPanel(p: Props) {
  const [pay, setPay] = useState<PayMode | null>(null);
  const subtotal = sumLines(p.lines);
  const total = roundTotal(subtotal, p.settings.rounding);
  const sel = p.lines.find((l) => l.pid === p.selected) ?? null;
  useEffect(() => { if (!p.lines.length) setPay(null); }, [p.lines.length]);

  const payBtn = (m: PayMode, label: string, icon: React.ReactNode, cls: string) => (
    <button disabled={!p.lines.length || p.checkoutBusy} onClick={() => setPay(m)} className={`flex min-h-[64px] flex-col items-center justify-center rounded-2xl text-base font-black text-white disabled:opacity-30 ${cls}`}>{icon}{label}</button>
  );

  return (
    <aside className={`fixed inset-x-0 bottom-0 z-30 flex flex-col border-t border-slate-200 bg-white shadow-card md:static md:z-auto md:w-[35%] md:min-w-[340px] md:max-w-[640px] md:flex-none md:border-l md:border-t-0 ${p.open ? 'max-md:h-[90dvh]' : ''}`}>
      <button onClick={() => p.setOpen(!p.open)} className="flex min-h-[64px] w-full items-center justify-between bg-ink px-4 text-white md:hidden">
        <span className="flex items-center gap-2 text-lg font-bold"><ShoppingBasket /> {p.lines.length} item{p.lines.length === 1 ? '' : 's'}{p.held.length > 0 && <span className="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-black text-black">Held {p.held.length} ⏸</span>}</span>
        <span className="flex items-center gap-2 text-2xl font-black tabular-nums">{money(total)} {p.open ? <ChevronDown /> : <ChevronUp />}</span>
      </button>
      <div className={`${p.open ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col md:flex`}>
        <div className="flex items-center gap-2 border-b-2 border-slate-200 p-2">
          <div className="flex-1 whitespace-nowrap text-xl font-black">Order #{p.nextToken}</div>
          <button onClick={p.onHold} disabled={!p.lines.length} className="flex min-h-[48px] items-center gap-1 rounded-xl bg-amber-300 px-3 font-extrabold disabled:opacity-30"><Pause size={18} /> Hold</button>
          <button onClick={p.onClear} disabled={!p.lines.length} aria-label="Clear cart" className="grid min-h-[48px] min-w-[48px] place-items-center rounded-xl bg-red-100 text-red-700 disabled:opacity-30"><Trash2 size={20} /></button>
        </div>
        {p.held.length > 0 && (
          <div className="flex gap-2 overflow-x-auto border-b-2 border-slate-200 p-2">
            {p.held.map((h, i) => (
              <button key={h.id} onClick={() => p.onResume(h)} className="flex min-h-[52px] shrink-0 items-center gap-2 rounded-xl bg-amber-100 px-3 font-extrabold ring-2 ring-amber-500">
                <Play size={16} /> Held {i + 1} · {h.lines.length} items · {money(sumLines(h.lines))}
              </button>
            ))}
          </div>
        )}
        <div className={`min-h-0 flex-1 space-y-2 overflow-y-auto p-2 ${pay ? 'max-md:hidden short:hidden' : ''}`}>
          {!p.lines.length && <p className="py-10 text-center text-lg font-bold text-slate-400">Tap a vegetable to start billing</p>}
          {p.lines.map((l) => (
            <div key={l.pid} className={`flex items-stretch rounded-xl ring-2 ${l.pid === p.selected ? 'bg-green-50 ring-green-600' : 'bg-white ring-slate-300'}`}>
              <button onClick={() => p.onSelect(l.pid === p.selected ? null : l.pid)} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-2 px-2 text-left">
                <span className="text-3xl">{l.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-extrabold leading-tight">{l.name}{l.variantLabel && <span className="text-sm text-slate-500"> · {l.variantLabel}</span>}</span>
                  <span className="block text-sm font-bold text-slate-600">{qtyText(l)} × {money(l.rate)}/{l.unit}</span>
                </span>
                <span className="text-2xl font-black tabular-nums">{money(lineTotal(l))}</span>
              </button>
              <button onClick={() => p.onRemove(l.pid)} aria-label={`Remove ${l.name}`} className="grid min-w-[52px] place-items-center rounded-r-xl text-red-600"><X /></button>
            </div>
          ))}
          {sel && <WeightPad line={sel} onQty={(q) => p.onQty(sel.pid, q)} onClose={() => p.onSelect(null)} />}
        </div>
        <div className="mt-auto max-h-[62dvh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white p-2">
          {p.settings.rounding !== 'none' && total !== subtotal && (
            <div className="flex justify-between text-sm font-bold text-slate-600"><span>Subtotal {money(subtotal)}</span><span>Round-off {total - subtotal > 0 ? '+' : '−'}{money(Math.abs(total - subtotal))}</span></div>
          )}
          <div className="mb-1 flex items-center justify-between"><button onClick={p.onSpeakTotal} aria-label="Speak total" className="flex min-h-[48px] items-center gap-2 rounded-xl bg-slate-100 px-3 text-lg font-black"><Volume2 size={20} /> TOTAL</button><span className="text-4xl font-black tabular-nums">{money(total)}</span></div>
          {pay ? (
            <PayPanel mode={pay} total={total} settings={p.settings} busy={p.checkoutBusy} onBack={() => setPay(null)} onConfirm={(e) => { setPay(null); p.onCheckout(pay, e); }} />
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {payBtn('cash', 'CASH', <Banknote />, 'bg-green-600 active:bg-green-700')}
              {payBtn('upi', 'UPI / QR', <Smartphone />, 'bg-indigo-600 active:bg-indigo-700')}
              {payBtn('udhar', 'UDHAR', <BookOpen />, 'bg-rose-600 active:bg-rose-700')}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
