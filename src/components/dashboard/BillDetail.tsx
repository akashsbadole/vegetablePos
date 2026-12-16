'use client';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, Check, Printer, RotateCcw, Share2 } from 'lucide-react';
import {
  type Bill, type OrderStatus, type ReturnRequest, type Settings, type Unit,
  billText, db, money, planReturn, processReturn, qtyText, setBillStatus,
} from '@/lib/pos';
import { Button, Input } from '@/components/ui/primitives';

export async function shareBill(b: Bill, settings: Settings): Promise<void> {
  const text = billText(b, settings);
  if (navigator.share) { try { await navigator.share({ title: `${settings.shopName} — Order #${b.token}`, text }); return; } catch { /* cancelled */ } }
  if (b.customerPhone) { window.open(`https://wa.me/${b.customerPhone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`, '_blank'); return; }
  try { await navigator.clipboard.writeText(text); } catch { /* unavailable */ }
}

/** Share a report text by email (mailto) or WhatsApp (wa.me). Returns the channel used. */
export function shareReport(text: string, shopName: string, toEmail?: string, toWhatsapp?: string): 'email' | 'whatsapp' | 'clipboard' {
  const subject = `${shopName} — End-of-Day Report`;
  if (toEmail) { window.open(`mailto:${toEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`, '_blank'); return 'email'; }
  if (toWhatsapp) { window.open(`https://wa.me/${String(toWhatsapp).replace(/[^\d+]/g, '')}?text=${encodeURIComponent(text)}`, '_blank'); return 'whatsapp'; }
  try { navigator.clipboard.writeText(text); return 'clipboard'; } catch { return 'clipboard'; }
}

const STATUSES: { v: OrderStatus; l: string }[] = [
  { v: 'preparing', l: 'Preparing' }, { v: 'ready', l: 'Ready' }, { v: 'delivered', l: 'Delivered' },
];
const fmtQtyInput = (unit: Unit, qty: number): string => String(+(qty / 1000).toFixed(3));
const parseQtyInput = (raw: string): number => {
  const n = parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
};

export default function BillDetail({ bill, settings, onPrint, onVoid, canVoid, actor }: {
  bill: Bill; settings: Settings; onPrint: (b: Bill) => void; onVoid?: (b: Bill, reason: string) => void; canVoid?: boolean; actor?: string;
}) {
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [showReturn, setShowReturn] = useState(false);
  const [retQty, setRetQty] = useState<Record<string, string>>({});
  const [retMethod, setRetMethod] = useState<'cash' | 'upi'>('cash');
  const [retReason, setRetReason] = useState('');
  const [retRestock, setRetRestock] = useState(false);
  const [retError, setRetError] = useState('');
  const [retBusy, setRetBusy] = useState(false);
  const [retNotice, setRetNotice] = useState('');
  const prior = useLiveQuery(() => db.returns.where('billId').equals(bill.id).toArray(), [bill.id]) ?? [];

  const sold = useMemo(() => {
    const map = new Map<string, { pid: string; name: string; unit: Unit; rate: number; soldQty: number; returnedQty: number }>();
    for (const l of bill.lines) {
      const cur = map.get(l.pid);
      if (cur) cur.soldQty += l.qty;
      else map.set(l.pid, { pid: l.pid, name: l.name, unit: l.unit, rate: l.rate, soldQty: l.qty, returnedQty: 0 });
    }
    for (const r of prior) for (const l of r.lines) {
      const cur = map.get(l.pid);
      if (cur) cur.returnedQty += l.qty;
    }
    return [...map.values()].map((x) => ({ ...x, remaining: Math.max(0, x.soldQty - x.returnedQty) }));
  }, [bill.lines, prior]);

  const requested = useMemo<ReturnRequest[]>(
    () => sold.map((s) => ({ pid: s.pid, qty: parseQtyInput(retQty[s.pid] ?? '') })).filter((r) => r.qty > 0),
    [sold, retQty],
  );
  const retPlan = useMemo(() => (showReturn && requested.length ? planReturn(bill, requested, prior) : null), [showReturn, requested, bill, prior]);

  const openReturn = () => {
    setRetError(''); setRetNotice('');
    if (!showReturn) {
      const init: Record<string, string> = {};
      for (const s of sold) if (s.remaining > 0) init[s.pid] = fmtQtyInput(s.unit, s.remaining);
      setRetQty(init); setRetReason('');
    }
    setShowReturn((v) => !v);
  };

  const submitReturn = async () => {
    if (retBusy) return;
    setRetError('');
    if (!requested.length) { setRetError('Enter a return quantity for at least one item'); return; }
    if (!retPlan || !retPlan.ok) { setRetError(retPlan && !retPlan.ok ? retPlan.error : 'Nothing to return'); return; }
    setRetBusy(true);
    try {
      const rec = await processReturn(bill.id, requested, { method: retMethod, reason: retReason, restock: retRestock, actor });
      setShowReturn(false); setRetQty({}); setRetReason('');
      setRetNotice(`Refunded ${money(rec.refundAmount)} via ${rec.method.toUpperCase()}${rec.restocked ? ' · items restocked' : ''}`);
    } catch (e) {
      setRetError(e instanceof Error ? e.message : 'Return failed');
    } finally { setRetBusy(false); }
  };

  const curStatus: OrderStatus = bill.status ?? 'preparing';

  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="bill-detail">
      <pre className="whitespace-pre-wrap font-sans text-sm font-semibold text-slate-800">{billText(bill, settings)}</pre>
      {bill.cashier && <p className="mt-1 text-xs font-semibold text-slate-500">Cashier: {bill.cashier}</p>}
      {bill.voided === 1 && <p className="mt-1 text-xs font-bold text-red-700">Voided{ bill.voidedAt ? ` · ${new Date(bill.voidedAt).toLocaleString('en-IN')}` : ''}{bill.voidReason ? ` · ${bill.voidReason}` : ''}</p>}
      {bill.voided !== 1 && (
        <div className="mt-2">
          <div role="group" aria-label="Order status" className="grid grid-cols-3 gap-1.5">
            {STATUSES.map((s) => (
              <button key={s.v} type="button" onClick={() => void setBillStatus(bill.id, s.v)} aria-pressed={curStatus === s.v}
                className={`min-h-[44px] rounded-lg px-2 text-sm font-bold transition ${curStatus === s.v ? 'bg-ink text-white' : 'bg-white text-slate-600 ring-1 ring-slate-300 hover:bg-slate-100'}`}>{s.l}</button>
            ))}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-500">
            {curStatus === 'ready' ? 'Ready — shown on the customer queue screen.' : curStatus === 'delivered' ? 'Delivered — cleared from the customer queue.' : 'Preparing — shown on the customer queue screen.'}
          </p>
        </div>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => onPrint(bill)}><Printer size={18} /> Print</Button>
        <Button variant="secondary" onClick={() => void shareBill(bill, settings)}><Share2 size={18} /> Share</Button>
      </div>
      {bill.voided !== 1 && (
        <Button variant="secondary" className="mt-2 w-full" onClick={openReturn} aria-expanded={showReturn}>
          <RotateCcw size={17} /> {showReturn ? 'Close return / refund' : 'Return / refund'}
        </Button>
      )}
      {retNotice && <p role="status" className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-bold text-brand-700 ring-1 ring-brand-100">{retNotice}</p>}
      {prior.length > 0 && (
        <div className="mt-2 rounded-lg bg-white p-2 text-xs ring-1 ring-slate-200">
          <p className="font-bold text-slate-600">Returns on this bill</p>
          <ul className="mt-1 space-y-1">
            {prior.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-x-2 font-medium text-slate-600">
                <span>{new Date(r.createdAt).toLocaleString('en-IN')} · {r.method.toUpperCase()}{r.restocked ? ' · restocked' : ''}</span>
                <span className="font-bold text-slate-800">−{money(r.refundAmount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {showReturn && bill.voided !== 1 && (
        <div className="mt-2 space-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
          {sold.every((s) => s.remaining <= 0) ? (
            <p className="text-sm font-semibold text-slate-600">Every item on this bill has already been returned.</p>
          ) : (
            <>
              <p className="text-sm font-bold text-slate-700">Select quantities to return</p>
              <ul className="space-y-2">
                {sold.filter((s) => s.remaining > 0).map((s) => (
                  <li key={s.pid} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
                      {s.name}
                      <span className="block text-xs font-medium text-slate-500">{qtyText({ unit: s.unit, qty: s.remaining })} left of {qtyText({ unit: s.unit, qty: s.soldQty })} sold</span>
                    </span>
                    <label className="flex items-center gap-1 text-xs font-bold text-slate-500">
                      <Input type="number" inputMode="decimal" min={0} step={s.unit === 'kg' ? '0.05' : '0.5'} value={retQty[s.pid] ?? ''}
                        aria-label={`Return quantity for ${s.name}`} className="w-24"
                        onChange={(e) => setRetQty((cur) => ({ ...cur, [s.pid]: e.target.value }))} />
                      {s.unit}
                    </label>
                    <button type="button" className="min-h-[44px] rounded-lg px-2 text-xs font-bold text-brand-700 underline-offset-2 hover:underline"
                      onClick={() => setRetQty((cur) => ({ ...cur, [s.pid]: fmtQtyInput(s.unit, s.remaining) }))}>All</button>
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-500">Refund method
                  <select value={retMethod} onChange={(e) => setRetMethod(e.target.value as 'cash' | 'upi')} aria-label="Refund method"
                    className="mt-1 min-h-[44px] w-full rounded-lg px-2 text-sm font-semibold ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600">
                    <option value="cash">Cash refund</option>
                    <option value="upi">UPI refund</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-500">Reason
                  <Input value={retReason} onChange={(e) => setRetReason(e.target.value)} placeholder="e.g. spoiled / wrong item" aria-label="Return reason" className="mt-1" />
                </label>
              </div>
              <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold text-slate-700">
                <input type="checkbox" checked={retRestock} onChange={(e) => setRetRestock(e.target.checked)} className="h-5 w-5 accent-emerald-600" />
                Put returned items back into tracked stock
              </label>
              {retPlan && (
                retPlan.ok
                  ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">Refund due: <span className="text-ink">{money(retPlan.refundAmount)}</span> <span className="font-medium text-slate-500">({retPlan.lines.map((l) => `${l.name} ${qtyText(l)}`).join(', ')})</span></p>
                  : <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 ring-1 ring-rose-200">{retPlan.error}</p>
              )}
              {retError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 ring-1 ring-rose-200">{retError}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setShowReturn(false)}>Cancel</Button>
                <Button disabled={retBusy || !retPlan?.ok} onClick={() => void submitReturn()}><Check size={17} /> Process refund</Button>
              </div>
            </>
          )}
        </div>
      )}
      {canVoid && bill.voided !== 1 && onVoid && !voiding && (
        <Button variant="ghost" className="mt-2 min-h-[44px] w-full text-red-700 ring-1 ring-red-200" onClick={() => setVoiding(true)}><Ban size={17} /> Void bill</Button>
      )}
      {canVoid && bill.voided !== 1 && onVoid && voiding && (
        <div className="mt-2 space-y-2 rounded-lg bg-white p-2 ring-1 ring-red-200">
          <label className="block text-sm font-bold text-slate-600">Reason for voiding
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong item charged" className="mt-1" />
          </label>
          <p className="text-xs font-medium text-slate-500">Stock is restored and the bill stops counting in sales reports. History is kept.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setVoiding(false)}>Cancel</Button>
            <Button onClick={() => { onVoid(bill, reason); setVoiding(false); setReason(''); }}>Confirm void</Button>
          </div>
        </div>
      )}
    </div>
  );
}
