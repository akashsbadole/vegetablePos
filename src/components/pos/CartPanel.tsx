'use client';
import { useEffect, useRef, useState } from 'react';
import { toDataURL } from 'qrcode';
import { ArrowLeft, Banknote, BookOpen, Calculator, Check, ChevronDown, ChevronUp, Minus, Pause, Play, Plus, Phone, QrCode, ShoppingBasket, Split, User, Volume2, X } from 'lucide-react';
import {
  type CheckoutExtra, type Held, type Line, type PayMode, type PaymentMode, type PaymentPart, type Settings,
  billChange, discountFromInput, lineTotal, money, qtyText, roundTotal, sumLines, upiPayUrl, validatePayments,
} from '@/lib/pos';
import { createUpiIntent, fetchUpiIntent, UPI_POLL_MS } from '@/lib/upi';
import { usePosStore } from '@/lib/store';
import WeightPad from './WeightPad';

interface Props {
  held: Held[]; onHold: () => void; onResume: (h: Held) => void;
  nextToken: number; settings: Settings; onCheckout: (m: PayMode, e: CheckoutExtra) => void;
  onSpeakTotal: () => void; checkoutBusy?: boolean;
}

interface SplitPart { mode: PaymentMode; amount: string; tendered: string; }
const toPaise = (s: string): number => { const n = parseFloat(s); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };

function PayPanel({ mode, total, settings, busy, initialTendered, initialName, initialPhone, onBack, onConfirm }: {
  mode: PayMode; total: number; settings: Settings; busy?: boolean;
  initialTendered?: number | null; initialName?: string; initialPhone?: string;
  onBack: () => void; onConfirm: (e: CheckoutExtra) => void;
}) {
  const [tendered, setTendered] = useState<number | null>(initialTendered ?? null);
  const [name, setName] = useState(initialName ?? '');
  const [phone, setPhone] = useState(initialPhone ?? '');
  const [qr, setQr] = useState('');
  const [intentState, setIntentState] = useState<'idle' | 'creating' | 'pending' | 'paid' | 'unavailable' | 'timeout'>('idle');
  const [intentMsg, setIntentMsg] = useState('');
  const [parts, setParts] = useState<SplitPart[]>([
    { mode: 'cash', amount: '', tendered: '' },
    { mode: 'upi', amount: '', tendered: '' },
  ]);
  const upiRef = useRef(`VP${Date.now().toString(36).toUpperCase()}`);
  const confirmed = useRef(false);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;
  const confirmOnce = (e: CheckoutExtra) => { if (confirmed.current) return; confirmed.current = true; onConfirmRef.current(e); };

  useEffect(() => {
    if (mode !== 'upi') return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let attempts = 0;
    setQr(''); setIntentState('creating'); setIntentMsg('Creating UPI payment request…');
    if (settings.upiId) {
      const url = upiPayUrl(settings.upiId, settings.shopName, total, upiRef.current);
      toDataURL(url, { width: 240, margin: 1 }).then((u) => { if (!cancelled) setQr(u); }).catch(() => undefined);
    }
    void createUpiIntent(total, upiRef.current).then(({ intent, unavailable }) => {
      if (cancelled) return;
      if (!intent) {
        setIntentState('unavailable');
        setIntentMsg(unavailable ?? 'Auto-confirm unavailable — confirm manually after checking your UPI app.');
        return;
      }
      if (intent.status === 'paid') {
        setIntentState('paid'); setIntentMsg('Payment confirmed automatically ✓');
        confirmOnce({ upiRef: intent.ref ?? upiRef.current });
        return;
      }
      setIntentState('pending');
      setIntentMsg(`Waiting for UPI confirmation… Ref ${intent.ref ?? upiRef.current}`);
      timer = setInterval(async () => {
        attempts++;
        if (attempts > 72) {
          if (timer) clearInterval(timer);
          setIntentState('timeout');
          setIntentMsg('Auto-confirm timed out — check your UPI app and press PAYMENT RECEIVED.');
          return;
        }
        const cur = await fetchUpiIntent(intent.id);
        if (cancelled) return;
        if (cur?.status === 'paid') {
          if (timer) clearInterval(timer);
          setIntentState('paid'); setIntentMsg('Payment confirmed automatically ✓');
          confirmOnce({ upiRef: cur.ref ?? intent.ref ?? upiRef.current });
        } else if (cur?.status === 'failed') {
          if (timer) clearInterval(timer);
          setIntentState('unavailable');
          setIntentMsg('Payment failed or cancelled — try again or confirm manually after checking your UPI app.');
        }
      }, UPI_POLL_MS);
    }).catch(() => {
      if (!cancelled) { setIntentState('unavailable'); setIntentMsg('Auto-confirm unavailable — confirm manually after checking your UPI app.'); }
    });
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [mode, total, settings.upiId, settings.shopName]);

  const change = mode === 'cash' && tendered !== null ? tendered - total : 0;
  const confirmCls = 'sticky bottom-0 z-10 mt-2 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-md bg-primary text-lg font-headline font-bold text-on-primary transition hover:bg-primary-container active:bg-primary-container disabled:opacity-40';
  const denom = (active: boolean) => `min-h-[52px] rounded border font-headline text-lg font-bold transition ${active ? 'border-inverse-surface bg-inverse-surface text-inverse-on-surface' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:border-primary'}`;

  // Split-payment derivations
  const splitPaise = parts.map((p) => ({ ...p, paise: toPaise(p.amount) }));
  const allocated = splitPaise.reduce((s, p) => s + p.paise, 0);
  const remaining = total - allocated;
  const buildPayments = (): PaymentPart[] => splitPaise
    .filter((p) => p.paise > 0)
    .map((p) => ({
      mode: p.mode, amount: p.paise,
      ...(p.mode === 'cash' && p.tendered.trim() ? { tendered: toPaise(p.tendered) } : {}),
    }));
  const hasUdharPart = splitPaise.some((p) => p.mode === 'udhar' && p.paise > 0);
  const splitPayments = buildPayments();
  const splitCheck = remaining !== 0
    ? { ok: false as const, error: remaining > 0 ? `${money(remaining)} still to allocate` : `Over-allocated by ${money(-remaining)}` }
    : validatePayments(splitPayments, total);
  const splitError = !splitCheck.ok ? splitCheck.error : hasUdharPart && !name.trim() ? 'Customer name is required for the udhar part' : '';
  const splitChange = billChange({ mode: 'split', total, tendered: null, payments: splitPayments });
  const setPart = (i: number, patch: Partial<SplitPart>) => setParts((cur) => cur.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const confirmSplit = () => {
    if (splitError || busy) return;
    const stamp = Date.now().toString(36).toUpperCase();
    let upiSeen = 0;
    const payments: PaymentPart[] = splitPaise.filter((p) => p.paise > 0).map((p, i) => ({
      mode: p.mode, amount: p.paise,
      ...(p.mode === 'cash' && p.tendered.trim() ? { tendered: toPaise(p.tendered) } : {}),
      ...(p.mode === 'upi' ? { ref: `SP${stamp}-${++upiSeen || i + 1}` } : {}),
    }));
    confirmOnce({
      payments, tendered: null,
      upiRef: payments.some((p) => p.mode === 'upi') ? `SP${stamp}` : undefined,
      name: name.trim() || undefined, phone: phone.trim() || undefined,
    });
  };

  return (
    <div>
      <button onClick={onBack} className="mb-1 flex min-h-[44px] items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-on-surface"><ArrowLeft size={17} aria-hidden="true" /> Back · {mode.toUpperCase()} {money(total)}</button>
      {mode === 'cash' && (
        <>
          <div className="grid grid-cols-5 gap-1.5">
            {[50, 100, 200, 500].map((d) => (
              <button key={d} onClick={() => setTendered(d * 100)} className={denom(tendered === d * 100)}>₹{d}</button>
            ))}
            <button onClick={() => setTendered(total)} className={`${denom(tendered === total)} text-base`}>Exact</button>
          </div>
          <input type="number" inputMode="numeric" min={0} step="0.5" value={tendered === null ? '' : tendered / 100} placeholder="Other amount received ₹" aria-label="Other amount received"
            onChange={(e) => { const v = parseFloat(e.target.value); setTendered(v > 0 ? Math.round(v * 100) : null); }}
            className="mt-1.5 min-h-[48px] w-full rounded border border-outline-variant bg-surface-container-lowest px-3 text-base font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
          {tendered !== null && (
            <div className={`mt-1.5 rounded px-2 py-1.5 text-center font-headline text-xl font-bold ${change >= 0 ? 'bg-secondary-container text-on-secondary-container' : 'bg-udhar-container text-on-udhar-container'}`}>
              {change >= 0 ? `Return ${money(change)}` : `Short ${money(-change)}`}
            </div>
          )}
          <button className={confirmCls} disabled={busy || (tendered !== null && change < 0)} onClick={() => confirmOnce({ tendered: tendered ?? total })}><Check size={20} aria-hidden="true" /> CONFIRM CASH {money(total)}</button>
        </>
      )}
      {mode === 'upi' && (
        <>
          <div className="grid place-items-center rounded border border-outline-variant bg-surface-container-lowest p-2">
            {qr ? <img src={qr} alt="UPI QR" className="h-40 w-40 short:h-28 short:w-28" /> : <p className="py-4 text-center text-sm font-semibold text-on-surface-variant">{settings.upiId ? 'Generating QR…' : 'Add your UPI ID in Summary → Settings to show a QR. You can still confirm payment below.'}</p>}
            {qr && <p className="text-sm font-semibold">Scan to pay {money(total)}</p>}
            <p className="text-xs font-medium text-on-surface-variant">Ref {upiRef.current}</p>
          </div>
          <p className={`mt-1.5 rounded px-2 py-1.5 text-center text-xs font-semibold ${intentState === 'paid' ? 'bg-secondary-container text-on-secondary-container' : intentState === 'pending' || intentState === 'creating' ? 'bg-upi-container text-on-upi-container' : 'bg-surface-container text-on-surface-variant'}`}>{intentMsg}</p>
          <button className={confirmCls} disabled={busy} onClick={() => confirmOnce({ upiRef: upiRef.current })}><Check size={20} aria-hidden="true" /> PAYMENT RECEIVED</button>
        </>
      )}
      {mode === 'udhar' && (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name *" autoFocus className="min-h-[52px] w-full rounded border border-outline-variant bg-surface-container-lowest px-3 text-base font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
          <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))} inputMode="tel" placeholder="Phone (optional)" className="mt-1.5 min-h-[52px] w-full rounded border border-outline-variant bg-surface-container-lowest px-3 text-base font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
          <button className={confirmCls} disabled={busy || !name.trim()} onClick={() => confirmOnce({ name: name.trim(), phone })}><Check size={20} aria-hidden="true" /> SAVE UDHAR {money(total)}</button>
        </>
      )}
      {mode === 'split' && (
        <>
          <div className="space-y-1.5">
            {parts.map((part, i) => (
              <div key={i} className="rounded border border-outline-variant bg-surface-container-lowest p-1.5">
                <div className="flex items-center gap-1.5">
                  <select value={part.mode} onChange={(e) => setPart(i, { mode: e.target.value as PaymentMode, tendered: '' })} aria-label={`Split part ${i + 1} mode`}
                    className="min-h-[44px] rounded border border-outline-variant bg-surface-container-low px-1.5 text-sm font-semibold outline-none focus:border-primary">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="udhar">Udhar</option>
                  </select>
                  <span className="text-sm font-semibold text-on-surface-variant">₹</span>
                  <input type="number" inputMode="decimal" min={0} step="1" value={part.amount} onChange={(e) => setPart(i, { amount: e.target.value })} aria-label={`Split part ${i + 1} amount`} placeholder="Amount"
                    className="min-h-[44px] min-w-0 flex-1 rounded border border-outline-variant bg-surface-container-lowest px-2 text-right font-headline text-base font-bold outline-none focus:border-primary" />
                  <button type="button" disabled={parts.length <= 2} onClick={() => setParts((cur) => cur.filter((_, idx) => idx !== i))} aria-label={`Remove split part ${i + 1}`}
                    className="grid min-h-[44px] min-w-[40px] place-items-center rounded text-error transition hover:bg-error-container disabled:opacity-30"><X size={17} aria-hidden="true" /></button>
                </div>
                {part.mode === 'cash' && (
                  <input type="number" inputMode="decimal" min={0} step="1" value={part.tendered} onChange={(e) => setPart(i, { tendered: e.target.value })} aria-label={`Split part ${i + 1} cash received`} placeholder="Cash received (optional — defaults to amount)"
                    className="mt-1 min-h-[40px] w-full rounded border border-outline-variant bg-surface-container-lowest px-2 text-sm font-semibold outline-none focus:border-primary" />
                )}
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={parts.length >= 6} onClick={() => setParts((cur) => [...cur, { mode: cur.some((p) => p.mode === 'cash') ? 'upi' : 'cash', amount: '', tendered: '' }])}
              className="min-h-[40px] rounded border border-outline-variant bg-surface-container-lowest px-2.5 text-sm font-semibold text-on-surface hover:bg-surface-container disabled:opacity-40">+ Add part</button>
            {remaining !== 0 && (
              <button type="button" onClick={() => { const idx = parts.findIndex((p) => !p.amount); const at = idx >= 0 ? idx : 0; setPart(at, { amount: String(remaining / 100) }); }}
                className="min-h-[40px] rounded bg-upi-container px-2.5 text-sm font-semibold text-on-upi-container">Fill remaining {money(remaining > 0 ? remaining : 0)}</button>
            )}
            <span className={`ml-auto text-sm font-headline font-bold tabular-nums ${remaining === 0 ? 'text-primary' : remaining > 0 ? 'text-on-surface-variant' : 'text-error'}`}>
              {remaining === 0 ? 'Fully allocated' : remaining > 0 ? `Left ${money(remaining)}` : `Over ${money(-remaining)}`}
            </span>
          </div>
          {splitChange > 0 && <p className="mt-1 rounded bg-secondary-container px-2 py-1 text-center text-sm font-bold text-on-secondary-container">Change to return {money(splitChange)}</p>}
          {hasUdharPart && (
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name *" aria-label="Udhar customer name" className="min-h-[44px] rounded border border-outline-variant bg-surface-container-lowest px-2 text-sm font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
              <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))} inputMode="tel" placeholder="Phone (optional)" aria-label="Udhar customer phone" className="min-h-[44px] rounded border border-outline-variant bg-surface-container-lowest px-2 text-sm font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            </div>
          )}
          {splitError && <p className="mt-1.5 rounded bg-hold-container px-2 py-1 text-center text-sm font-semibold text-on-hold-container">{splitError}</p>}
          <button className={confirmCls} disabled={busy || !!splitError} onClick={confirmSplit}><Check size={20} aria-hidden="true" /> CONFIRM SPLIT {money(total)}</button>
        </>
      )}
    </div>
  );
}

export default function CartPanel(p: Props) {
  const [pay, setPay] = useState<PayMode | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcBuffer, setCalcBuffer] = useState('');
  const [calcDisplay, setCalcDisplay] = useState('0');
  const lines = usePosStore((s) => s.lines);
  const selected = usePosStore((s) => s.selected);
  const drawerOpen = usePosStore((s) => s.drawerOpen);
  const customerName = usePosStore((s) => s.customerName);
  const customerPhone = usePosStore((s) => s.customerPhone);
  const paidRupees = usePosStore((s) => s.paidRupees);
  const discountKind = usePosStore((s) => s.discountKind);
  const discountRaw = usePosStore((s) => s.discountRaw);
  const selectLine = usePosStore((s) => s.selectLine);
  const setQty = usePosStore((s) => s.setQty);
  const removeLine = usePosStore((s) => s.removeLine);
  const clearCart = usePosStore((s) => s.clearCart);
  const setDrawerOpen = usePosStore((s) => s.setDrawerOpen);
  const setCustomerName = usePosStore((s) => s.setCustomerName);
  const setCustomerPhone = usePosStore((s) => s.setCustomerPhone);
  const setPaidRupees = usePosStore((s) => s.setPaidRupees);
  const setDiscountKind = usePosStore((s) => s.setDiscountKind);
  const setDiscountRaw = usePosStore((s) => s.setDiscountRaw);
  const subtotal = sumLines(lines);
  const discountInfo = discountFromInput(subtotal, discountKind, discountRaw);
  const discounted = subtotal - discountInfo.discount;
  const total = roundTotal(discounted, p.settings.rounding);
  const sel = lines.find((l) => l.pid === selected) ?? null;
  const paidPaise = Math.round((parseFloat(paidRupees) || 0) * 100);
  const paidEntered = paidRupees !== '' && Number.isFinite(parseFloat(paidRupees));
  const diff = total - (paidEntered ? paidPaise : 0);

  useEffect(() => {
    if (!lines.length) { setPay(null); setCustomerName(''); setCustomerPhone(''); setPaidRupees(''); setCalcBuffer(''); setCalcDisplay('0'); }
  }, [lines.length, setCustomerName, setCustomerPhone, setPaidRupees]);

  const calcEval = (): number | null => {
    if (!calcBuffer) return null;
    try {
      const sanitized = calcBuffer.replace(/[^0-9+\-*/.]/g, '');
      if (!sanitized || /[+\-*/.]$/.test(sanitized)) throw new Error('incomplete');
      const res = Function('"use strict";return (' + sanitized + ')')() as unknown;
      if (typeof res !== 'number' || !Number.isFinite(res)) throw new Error('bad');
      return Math.round(res * 100) / 100;
    } catch { return null; }
  };
  const calcPress = (k: string) => {
    if (k === '=') {
      const r = calcEval();
      if (r === null) { setCalcDisplay('Err'); return; }
      setCalcDisplay(String(r)); setCalcBuffer(String(r)); return;
    }
    if (calcBuffer.length >= 24) return;
    const next = calcBuffer + k;
    setCalcBuffer(next); setCalcDisplay(next);
  };
  const calcClear = () => { setCalcBuffer(''); setCalcDisplay('0'); };
  const calcUseAsPaid = () => {
    const fromDisplay = parseFloat(calcDisplay);
    const r = calcBuffer && calcDisplay === calcBuffer ? calcEval() : (!Number.isNaN(fromDisplay) ? fromDisplay : null);
    if (r !== null && Number.isFinite(r)) setPaidRupees(String(r));
  };

  const confirmPay = (e: CheckoutExtra) => {
    if (!pay) return;
    const mode = pay;
    setPay(null);
    p.onCheckout(mode, { ...e, name: e.name ?? (customerName.trim() || undefined), phone: e.phone ?? (customerPhone.trim() || undefined) });
  };

  const adjust = (l: Line, delta: number) => {
    const q = l.qty + delta;
    if (q <= 0) removeLine(l.pid); else setQty(l.pid, q);
  };

  const payBtn = (m: PayMode, label: string, icon: React.ReactNode, cls: string) => (
    <button disabled={!lines.length || p.checkoutBusy} onClick={() => setPay(m)} className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 rounded-md py-2 font-headline text-[13px] font-bold text-white transition disabled:opacity-30 ${cls}`}>{icon}{label}</button>
  );

  const calcKey = (label: string, key: string, cls: string) => (
    <button type="button" onClick={() => key === 'C' ? calcClear() : calcPress(key)} aria-label={key === '/' ? 'Divide' : key === '*' ? 'Multiply' : key === '-' ? 'Minus' : key === '+' ? 'Plus' : undefined}
      className={`min-h-[40px] rounded border border-outline-variant/60 font-headline text-[15px] font-semibold transition ${cls}`}>{label}</button>
  );
  const digitCls = 'bg-surface-container text-on-surface hover:bg-surface-container-high';
  const opCls = 'bg-secondary-container text-on-secondary-container hover:opacity-90';

  return (
    <aside className={`fixed inset-x-0 bottom-0 z-30 flex flex-col border-t border-outline-variant bg-surface-container-lowest shadow-card md:static md:z-auto md:w-[372px] md:min-w-[340px] md:max-w-[440px] md:flex-none md:rounded-lg md:border ${drawerOpen ? 'max-md:h-[90dvh]' : ''}`}>
      <button onClick={() => setDrawerOpen(!drawerOpen)} aria-label={drawerOpen ? 'Close cart' : `Open cart, ${lines.length} item${lines.length === 1 ? '' : 's'}, total ${money(total)}`} aria-expanded={drawerOpen} className="flex min-h-[56px] w-full items-center justify-between bg-inverse-surface px-4 text-inverse-on-surface md:hidden">
        <span className="flex items-center gap-2 text-base font-bold"><ShoppingBasket aria-hidden="true" /> {lines.length} item{lines.length === 1 ? '' : 's'}{p.held.length > 0 && <span className="rounded-full bg-hold-container px-2 py-0.5 text-xs font-bold text-on-hold-container">Held {p.held.length} ⏸</span>}</span>
        <span className="flex items-center gap-2 font-headline text-xl font-bold tabular-nums">{money(total)} {drawerOpen ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}</span>
      </button>
      <div className={`${drawerOpen ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col md:flex`}>
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="whitespace-nowrap font-headline text-xl font-bold">Order #{p.nextToken}</span>
            <span className="rounded-full bg-surface-container px-2 py-0.5 text-xs font-semibold tabular-nums text-on-surface-variant">{lines.length} item{lines.length === 1 ? '' : 's'}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button onClick={p.onHold} disabled={!lines.length} className="flex min-h-[36px] items-center gap-1 rounded bg-hold-container px-2.5 text-[13px] font-headline font-semibold text-on-hold-container transition hover:opacity-90 disabled:opacity-40"><Pause size={16} aria-hidden="true" /> Hold</button>
            <button onClick={clearCart} disabled={!lines.length} aria-label="Clear cart" className="flex min-h-[36px] items-center gap-1 rounded bg-error-container px-2.5 text-[13px] font-headline font-semibold text-on-error-container transition hover:opacity-90 disabled:opacity-40"><X size={16} aria-hidden="true" /> Cancel</button>
          </div>
        </div>
        <div className="flex items-center gap-2 border-b border-outline-variant bg-surface-container-low px-3 py-1.5 short:hidden">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-1">
              <User size={16} className="shrink-0 text-on-surface-variant" aria-hidden="true" />
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} aria-label="Customer name for bill" placeholder="Customer for bill / Udhar…" className="min-w-0 flex-1 min-h-[34px] bg-transparent text-sm font-medium outline-none placeholder:text-on-surface-variant" />
            </div>
            <div className="flex items-center gap-1">
              <Phone size={16} className="shrink-0 text-on-surface-variant" aria-hidden="true" />
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value.replace(/[^\d+]/g, ''))} inputMode="tel" aria-label="Customer mobile number" placeholder="Mobile number" className="min-w-0 flex-1 min-h-[34px] bg-transparent text-sm font-medium outline-none placeholder:text-on-surface-variant" />
            </div>
          </div>
          {p.held.length > 0 && <span className="shrink-0 rounded bg-hold-container px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-on-hold-container">Held: {p.held.length}</span>}
        </div>
        {p.held.length > 0 && (
          <div className="flex gap-2 overflow-x-auto border-b border-outline-variant px-2 py-1.5">
            {p.held.map((h, i) => (
              <button key={h.id} onClick={() => p.onResume(h)} className="flex min-h-[40px] shrink-0 items-center gap-2 rounded bg-hold-container px-3 text-sm font-semibold text-on-hold-container ring-1 ring-on-hold-container/30">
                <Play size={14} aria-hidden="true" /> Held {i + 1}{h.name ? ` · ${h.name}` : ''} · {h.lines.length} items · {money(sumLines(h.lines))}
              </button>
            ))}
          </div>
        )}
        <div className={`order-scroll min-h-0 flex-1 overflow-y-auto ${pay ? 'max-md:hidden short:hidden' : ''}`}>
          {!lines.length && <p className="px-3 py-10 text-center text-sm font-medium text-on-surface-variant">Tap a vegetable to start billing</p>}
          <div className="divide-y divide-outline-variant/50">
            {lines.map((l) => {
              const step = l.unit === 'kg' ? 250 : 1000;
              const selectedLine = l.pid === selected;
              return (
                <div key={l.pid} className={`flex items-center gap-1 px-3 py-2 ${selectedLine ? 'bg-secondary-container/40' : ''}`}>
                  <button onClick={() => selectLine(selectedLine ? null : l.pid)} aria-pressed={selectedLine} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-surface-container text-base leading-none" aria-hidden="true">{l.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-headline text-[13px] font-semibold leading-tight">{l.name}{l.variantLabel && <span className="text-xs font-medium text-on-surface-variant"> · {l.variantLabel}</span>}</span>
                      <span className="block text-xs font-medium tabular-nums text-on-surface-variant">{qtyText(l)} × {money(l.rate)}/{l.unit}</span>
                    </span>
                  </button>
                  <span className="inline-flex shrink-0 items-center rounded border border-outline-variant bg-surface-container-low">
                    <button onClick={() => adjust(l, -step)} disabled={p.checkoutBusy} aria-label={`Decrease ${l.name} quantity`} className="grid h-9 w-8 place-items-center text-on-surface-variant transition hover:text-on-surface disabled:opacity-40"><Minus size={15} aria-hidden="true" /></button>
                    <span className="h-6 w-px bg-outline-variant" aria-hidden="true" />
                    <button onClick={() => adjust(l, step)} disabled={p.checkoutBusy} aria-label={`Increase ${l.name} quantity`} className="grid h-9 w-8 place-items-center text-on-surface-variant transition hover:text-on-surface disabled:opacity-40"><Plus size={15} aria-hidden="true" /></button>
                  </span>
                  <span className="w-16 shrink-0 text-right font-headline text-[15px] font-semibold tabular-nums">{money(lineTotal(l))}</span>
                  <button onClick={() => removeLine(l.pid)} aria-label={`Remove ${l.name}`} className="grid min-h-[40px] min-w-[36px] shrink-0 place-items-center rounded text-error transition hover:bg-error-container"><X size={18} aria-hidden="true" /></button>
                </div>
              );
            })}
          </div>
          {sel && <div className="p-2"><WeightPad line={sel} onQty={(q) => setQty(sel.pid, q)} onClose={() => selectLine(null)} scaleBaud={p.settings.scaleBaud} /></div>}
        </div>
        <div className="order-scroll mt-auto max-h-[62dvh] shrink-0 space-y-2 overflow-y-auto border-t border-outline-variant bg-surface-container-low p-3">
          {!pay && (
            <>
              <div className="flex items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container-lowest px-2 py-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">Discount</span>
                <button type="button" onClick={() => setDiscountKind('rupee')} aria-label="Discount in rupees" aria-pressed={discountKind === 'rupee'} className={`min-h-[32px] min-w-[32px] rounded px-1.5 text-xs font-bold ${discountKind === 'rupee' ? 'bg-inverse-surface text-inverse-on-surface' : 'bg-surface-container text-on-surface'}`}>₹</button>
                <button type="button" onClick={() => setDiscountKind('percent')} aria-label="Discount in percent" aria-pressed={discountKind === 'percent'} className={`min-h-[32px] min-w-[32px] rounded px-1.5 text-xs font-bold ${discountKind === 'percent' ? 'bg-inverse-surface text-inverse-on-surface' : 'bg-surface-container text-on-surface'}`}>%</button>
                <input type="number" inputMode="decimal" min={0} max={discountKind === 'percent' ? 100 : undefined} step="0.5" value={discountRaw} onChange={(e) => setDiscountRaw(e.target.value)} aria-label="Discount value" placeholder={discountKind === 'percent' ? '0%' : '0'}
                  className="min-h-[34px] w-20 rounded border border-outline-variant bg-surface-container-low px-1.5 text-right font-headline text-sm font-semibold tabular-nums outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
                {discountInfo.discount > 0 && <span className="ml-auto font-headline text-sm font-bold tabular-nums text-primary">−{money(discountInfo.discount)}</span>}
              </div>
              <div className="space-y-1.5 rounded-md border border-outline-variant bg-surface-container-lowest p-2 short:hidden">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="paid-amount" className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">Paid (₹)</label>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setPaidRupees(String(total / 100))} className="min-h-[28px] rounded bg-surface-container px-1.5 text-[11px] font-semibold text-on-surface transition hover:bg-surface-container-high">Exact</button>
                    <button type="button" onClick={() => setPaidRupees('200')} className="min-h-[28px] rounded bg-surface-container px-1.5 font-mono text-[11px] text-on-surface transition hover:bg-surface-container-high">₹200</button>
                    <button type="button" onClick={() => setPaidRupees('500')} className="min-h-[28px] rounded bg-surface-container px-1.5 font-mono text-[11px] text-on-surface transition hover:bg-surface-container-high">₹500</button>
                    <input id="paid-amount" type="number" inputMode="decimal" min={0} step="0.5" value={paidRupees} onChange={(e) => setPaidRupees(e.target.value)} placeholder="0" aria-label="Paid amount"
                      className="min-h-[32px] w-20 rounded border border-outline-variant bg-surface-container-low px-1.5 text-right font-headline text-[15px] font-semibold tabular-nums outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-outline-variant/50 pt-1.5">
                  {diff > 0 ? (
                    <><span className="text-[11px] font-semibold uppercase tracking-wide text-udhar">Udhar Balance Due:</span><span className="font-headline text-base font-bold tabular-nums text-udhar">{money(diff)}</span></>
                  ) : diff < 0 ? (
                    <><span className="text-[11px] font-semibold uppercase tracking-wide text-primary">Change to Return:</span><span className="font-headline text-base font-bold tabular-nums text-primary">{money(-diff)}</span></>
                  ) : (
                    <><span className="text-[11px] font-semibold uppercase tracking-wide text-primary">Settled (No Balance):</span><span className="font-headline text-base font-bold tabular-nums text-primary">₹0</span></>
                  )}
                </div>
              </div>
              {calcOpen && (
                <div className="space-y-1.5 rounded-md border border-outline-variant bg-surface-container-lowest p-2" aria-label="Quick calculator">
                  <div className="flex items-center justify-between gap-2 rounded border border-outline-variant bg-surface-container-low px-2 py-1">
                    <span className="truncate font-mono text-[11px] text-on-surface-variant">{calcBuffer || '0'}</span>
                    <span className="font-headline text-base font-bold tabular-nums">{calcDisplay}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {calcKey('7', '7', digitCls)}{calcKey('8', '8', digitCls)}{calcKey('9', '9', digitCls)}{calcKey('÷', '/', opCls)}
                    {calcKey('4', '4', digitCls)}{calcKey('5', '5', digitCls)}{calcKey('6', '6', digitCls)}{calcKey('×', '*', opCls)}
                    {calcKey('1', '1', digitCls)}{calcKey('2', '2', digitCls)}{calcKey('3', '3', digitCls)}{calcKey('−', '-', opCls)}
                    {calcKey('C', 'C', 'bg-error-container text-on-error-container hover:opacity-90')}{calcKey('0', '0', digitCls)}{calcKey('.', '.', digitCls)}{calcKey('+', '+', opCls)}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button type="button" onClick={() => calcPress('=')} aria-label="Equals" className="min-h-[40px] rounded bg-inverse-surface font-headline text-sm font-bold text-inverse-on-surface">=</button>
                    <button type="button" onClick={calcUseAsPaid} className="min-h-[40px] rounded bg-primary font-headline text-sm font-bold text-on-primary hover:bg-primary-container">Use as Paid</button>
                  </div>
                </div>
              )}
            </>
          )}
          {discountInfo.discount > 0 && (
            <div className="space-y-0.5 text-[13px] font-medium text-on-surface-variant">
              <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{money(subtotal)}</span></div>
              <div className="flex justify-between font-semibold text-primary"><span>Discount{discountKind === 'percent' && discountInfo.value ? ` (${discountInfo.value}%)` : ''}</span><span className="tabular-nums">−{money(discountInfo.discount)}</span></div>
            </div>
          )}
          {p.settings.rounding !== 'none' && total !== discounted && (
            <div className="flex justify-between text-[13px] font-medium text-on-surface-variant"><span>Subtotal {money(discounted)}</span><span>Round-off {total - discounted > 0 ? '+' : '−'}{money(Math.abs(total - discounted))}</span></div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button onClick={p.onSpeakTotal} aria-label="Speak total" className="flex min-h-[40px] items-center gap-1.5 rounded border border-outline-variant bg-surface-container-lowest px-2.5 font-headline text-sm font-bold text-on-surface transition hover:bg-surface-container"><Volume2 size={17} className="text-primary" aria-hidden="true" /> TOTAL</button>
              {!pay && (
                <button type="button" onClick={() => setCalcOpen(!calcOpen)} aria-expanded={calcOpen} className="flex min-h-[40px] items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2.5 font-headline text-sm font-semibold text-on-surface transition hover:bg-surface-container"><Calculator size={17} className="text-upi" aria-hidden="true" /> Calc</button>
              )}
            </div>
            <span className="font-display text-[32px] font-bold leading-9 tabular-nums">{money(total)}</span>
          </div>
          {pay ? (
            <PayPanel mode={pay} total={total} settings={p.settings} busy={p.checkoutBusy} initialTendered={paidEntered ? paidPaise : null} initialName={customerName} initialPhone={customerPhone} onBack={() => setPay(null)} onConfirm={confirmPay} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {payBtn('cash', 'CASH', <Banknote size={20} aria-hidden="true" />, 'bg-primary hover:bg-primary-container')}
              {payBtn('upi', 'UPI / QR', <QrCode size={20} aria-hidden="true" />, 'bg-upi hover:opacity-90')}
              {payBtn('udhar', 'UDHAR', <BookOpen size={20} aria-hidden="true" />, 'bg-udhar hover:opacity-90')}
              {payBtn('split', 'SPLIT PAY', <Split size={20} aria-hidden="true" />, 'bg-inverse-surface hover:opacity-90')}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
