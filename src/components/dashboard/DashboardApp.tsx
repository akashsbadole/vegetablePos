'use client';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Download, Mail, MessageCircle, Phone } from 'lucide-react';
import {
  DEFAULT_SETTINGS, type Bill, type Settings, db, downloadCsv, logUdharReminder, money, qtyText, recordUdharPayment,
  reminderLinks, seedProducts, today, udharOutstanding, udharReminderMessage, voidBill,
} from '@/lib/pos';
import { summarise, reportText, totalOutstanding } from '@/lib/report';
import { printBillNetwork } from '@/lib/print';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import BillPrint from '@/components/pos/BillPrint';
import BillDetail, { shareReport } from './BillDetail';
import { DailyBars, ModeDonut, TopBars } from './charts';
import ShiftCard from './ShiftCard';
import AuditCard from './AuditCard';

const shiftDay = (iso: string, delta: number): string => {
  const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + delta);
  return d.toLocaleDateString('en-CA');
};

export default function DashboardApp() {
  const { data: session } = useSession();
  const isOwner = (session?.user as { role?: string } | undefined)?.role === 'owner';
  const actor = session?.user?.email ?? session?.user?.name ?? 'local';
  const now = today();
  const [preset, setPreset] = useState<'today' | '7d' | '30d' | 'custom'>('today');
  const [from, setFrom] = useState(now);
  const [to, setTo] = useState(now);
  const [selBill, setSelBill] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi'>('cash');
  const [printBillState, setPrintBillState] = useState<Bill | null>(null);
  const [sharedVia, setSharedVia] = useState<'email' | 'whatsapp' | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => { seedProducts(); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    if (preset === 'today') { setFrom(now); setTo(now); }
    if (preset === '7d') { setFrom(shiftDay(now, -6)); setTo(now); }
    if (preset === '30d') { setFrom(shiftDay(now, -29)); setTo(now); }
  }, [preset, now]);

  const bills = useLiveQuery(() => db.bills.where('day').between(from, to, true, true).toArray(), [from, to]) ?? [];
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const udharAll = useLiveQuery(() => db.udhar.toArray(), []) ?? [];
  const payments = useLiveQuery(() => db.udharPayments.toArray(), []) ?? [];
  const returns = useLiveQuery(() => db.returns.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const settingsRow = useLiveQuery(() => db.settings.get('app'), []);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(settingsRow?.value ?? {}) };

  const report = useMemo(() => summarise(bills, from, to, products), [bills, from, to, products]);
  const outstandingRecs = udharAll.filter((u) => !u.settled && udharOutstanding(u) > 0).sort((a, b) => a.createdAt - b.createdAt);
  const owed = totalOutstanding(udharAll);
  const lowStock = products.filter((p) => p.active !== 0 && p.stockQty != null && p.stockQty <= 0);
  const rangeReturns = useMemo(() => returns.filter((r) => r.day >= from && r.day <= to), [returns, from, to]);
  const refundTotal = rangeReturns.reduce((s, r) => s + r.refundAmount, 0);

  const activity = useMemo(() => {
    const fromTs = new Date(`${from}T00:00:00`).getTime();
    const toTs = new Date(`${to}T23:59:59`).getTime();
    const items: { ts: number; label: string; amount: number; bill?: Bill }[] = [];
    for (const b of bills) items.push({ ts: b.createdAt, label: `Bill #${b.token} · ${b.mode.toUpperCase()}${b.voided === 1 ? ' · VOID' : ''}`, amount: b.total, bill: b });
    for (const u of udharAll) if (u.createdAt >= fromTs && u.createdAt <= toTs) items.push({ ts: u.createdAt, label: `Udhar to ${u.name}`, amount: u.amount });
    for (const p of payments) if (p.createdAt >= fromTs && p.createdAt <= toTs) {
      const u = udharAll.find((x) => x.id === p.udharId);
      items.push({ ts: p.createdAt, label: `Udhar payment from ${u?.name ?? 'customer'}${p.mode === 'upi' ? ' · UPI' : ''}`, amount: -p.amount });
    }
    return items.sort((a, b) => b.ts - a.ts).slice(0, 25);
  }, [bills, udharAll, payments, from, to]);

  const printBill = (b: Bill) => {
    setSelBill(b.id);
    setPrintBillState(b);
    const openDrawer = !!settings.openCashDrawer && (b.mode === 'cash' || (b.payments ?? []).some((p) => p.mode === 'cash'));
    const browserPrint = () => requestAnimationFrame(() => setTimeout(() => window.print(), 60));
    if (settings.printerMode === 'network' && settings.printerHost?.trim()) {
      void printBillNetwork(b, settings, openDrawer).then((r) => {
        if (!r.ok) {
          setToast(`${r.error ?? 'Network printer failed'} — falling back to browser print`);
          browserPrint();
        } else {
          setToast(`Bill #${b.token} sent to printer ${settings.printerHost}:${settings.printerPort ?? 9100}`);
        }
      });
      return;
    }
    browserPrint();
  };

  const shareToday = (channel: 'email' | 'whatsapp') => {
    const text = reportText(settings, from, to, report, owed);
    const toEmail = channel === 'email' ? settings.reportEmail : undefined;
    const toWhatsapp = channel === 'whatsapp' ? settings.reportWhatsapp : undefined;
    shareReport(text, settings.shopName, toEmail, toWhatsapp);
    setSharedVia(channel);
    setTimeout(() => setSharedVia(null), 4000);
  };

  const exportBills = () => downloadCsv(`bills-${from}-to-${to}.csv`, [
    ['Token', 'Date', 'Time', 'Mode', 'Items', 'Subtotal (₹)', 'Discount (₹)', 'Round-off (₹)', 'Tax (₹)', 'Total (₹)', 'Status', 'Customer', 'Phone', 'Counter', 'Cashier', 'Void', 'Void reason'],
    ...[...bills].sort((a, b) => a.createdAt - b.createdAt).map((b) => [
      b.token, b.day, new Date(b.createdAt).toLocaleTimeString('en-IN'), b.mode.toUpperCase(),
      b.lines.map((l) => `${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ''} ${qtyText(l)}`).join('; '),
      b.subtotal / 100, (b.discount ?? 0) / 100, b.roundOff / 100, (b.taxTotal ?? 0) / 100, b.total / 100,
      b.status ?? '', b.customerName ?? '', b.customerPhone ?? '', b.counterName ?? '', b.cashier ?? '', b.voided === 1 ? 'YES' : '', b.voidReason ?? '',
    ]),
  ]);
  const exportUdhar = () => downloadCsv(`udhar-${from}-to-${to}.csv`, [
    ['Date', 'Name', 'Phone', 'Amount (₹)', 'Paid (₹)', 'Outstanding (₹)', 'Status', 'Last reminded'],
    ...[...udharAll].sort((a, b) => a.createdAt - b.createdAt).map((u) => [
      new Date(u.createdAt).toLocaleDateString('en-IN'), u.name, u.phone, u.amount / 100, (u.paidAmount ?? 0) / 100,
      udharOutstanding(u) / 100, u.voided === 1 ? 'VOID' : u.settled ? 'PAID' : 'DUE', u.lastRemindedAt ? new Date(u.lastRemindedAt).toLocaleString('en-IN') : '',
    ]),
  ]);
  const exportReturns = () => downloadCsv(`returns-${from}-to-${to}.csv`, [
    ['Day', 'Time', 'Order token', 'Bill ID', 'Items', 'Refund (₹)', 'Method', 'Restocked', 'Reason', 'Cashier'],
    ...[...rangeReturns].sort((a, b) => a.createdAt - b.createdAt).map((r) => [
      r.day, new Date(r.createdAt).toLocaleTimeString('en-IN'), r.token, r.billId,
      r.lines.map((l) => `${l.name} ${qtyText(l)}`).join('; '), r.refundAmount / 100, r.method.toUpperCase(),
      r.restocked ? 'YES' : '', r.reason, r.cashier ?? '',
    ]),
  ]);

  const doRecordPayment = async (id: string) => {
    const u = udharAll.find((x) => x.id === id);
    if (!u) return;
    const amt = Math.round(parseFloat(payAmt || String(udharOutstanding(u) / 100)) * 100);
    if (!(amt > 0)) return;
    const left = await recordUdharPayment(id, amt, payNote || undefined, { mode: payMode, actor });
    setPayFor(null); setPayAmt(''); setPayNote('');
    setToast(`Payment saved · ${u.name} · ${left > 0 ? `${money(left)} still due` : 'fully settled'}`);
  };

  const shownBill = bills.find((b) => b.id === selBill) ?? null;
  const presets: { v: typeof preset; l: string }[] = [{ v: 'today', l: 'Today' }, { v: '7d', l: '7 days' }, { v: '30d', l: '30 days' }, { v: 'custom', l: 'Custom' }];

  return (
    <main className="min-h-0 flex-1 overflow-y-auto print:hidden">
      <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Dashboard</h1>
            <p className="font-semibold text-slate-500">{from} → {to}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Date range" className="flex gap-1 rounded-lg bg-white p-1 ring-1 ring-slate-200">
              {presets.map((p) => (
                <button key={p.v} onClick={() => setPreset(p.v)} aria-pressed={preset === p.v} className={`min-h-[40px] rounded-md px-3 text-sm font-bold ${preset === p.v ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{p.l}</button>
              ))}
            </div>
            {preset === 'custom' && (
              <>
                <Input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-auto" />
                <Input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-auto" />
              </>
            )}
          </div>
        </div>

        {toast && <div role="status" aria-live="polite" className="rounded-lg bg-brand-50 px-4 py-3 font-bold text-brand-700 ring-1 ring-brand-100">{toast}</div>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { l: 'Total sales', v: money(report.sales), s: `${report.billCount} bills · ${report.itemCount} items${report.discountTotal ? ` · discounts ${money(report.discountTotal)}` : ''}` },
            { l: 'Average bill', v: money(report.avgBill), s: 'per bill in range' },
            { l: 'Udhar due', v: money(owed), s: `${outstandingRecs.length} customers owe` },
            { l: 'Tax collected', v: money(report.taxCollected), s: settings.gstin ? `GSTIN ${settings.gstin}` : 'No GSTIN — exempt' },
          ].map((k) => (
            <Card key={k.l}><div className="text-sm font-bold text-slate-500">{k.l}</div><div className="mt-1 text-3xl font-extrabold tabular-nums tracking-tight">{k.v}</div><div className="text-sm font-medium text-slate-500">{k.s}</div></Card>
          ))}
        </div>

        {lowStock.length > 0 && (
          <Card className="border-rose-200 bg-rose-50">
            <p className="font-bold text-rose-800">Low stock: {lowStock.map((p) => p.name).join(', ')} <Link href="/products?filter=low" className="underline">Review products</Link></p>
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3"><h2 className="mb-2 text-lg font-extrabold">Sales by day</h2><DailyBars data={report.days} /></Card>
          <Card className="lg:col-span-2"><h2 className="mb-2 text-lg font-extrabold">Payment modes</h2><ModeDonut data={report.modes} /></Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><h2 className="mb-3 text-lg font-extrabold">Top products <span className="text-sm font-semibold text-slate-500">(pre round-off)</span></h2><TopBars items={report.top} /></Card>
          <Card>
            <h2 className="mb-3 text-lg font-extrabold">Recent activity</h2>
            {activity.length === 0 && <p className="text-slate-500">No activity in this range.</p>}
            <ul className="divide-y divide-slate-100">
              {activity.map((a, i) => (
                <li key={`${a.ts}-${i}`} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    {a.bill ? (
                      <button onClick={() => setSelBill(selBill === a.bill!.id ? null : a.bill!.id)} className="min-h-[44px] text-left font-bold text-brand-700 underline-offset-2 hover:underline">{a.label}</button>
                    ) : <span className="font-semibold">{a.label}</span>}
                    <span className="block text-xs font-medium text-slate-500">{new Date(a.ts).toLocaleString('en-IN')}</span>
                  </span>
                  <span className={`font-bold tabular-nums ${a.amount < 0 ? 'text-brand-700' : ''}`}>{a.amount < 0 ? `−${money(-a.amount)}` : money(a.amount)}</span>
                </li>
              ))}
            </ul>
            {shownBill && <div className="mt-3"><BillDetail bill={shownBill} settings={settings} onPrint={printBill} canVoid={isOwner} onVoid={(b, reason) => void voidBill(b.id, reason, actor)} actor={actor} /></div>}
          </Card>
        </div>

        <ShiftCard settings={settings} actor={actor} />

        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Returns &amp; refunds · {money(refundTotal)}</h2>
              <p className="text-sm font-medium text-slate-500">{rangeReturns.length} return{rangeReturns.length === 1 ? '' : 's'} in this range · process new returns from a bill in Recent activity</p>
            </div>
            <Button variant="secondary" onClick={exportReturns} disabled={!rangeReturns.length}><Download size={17} /> Returns CSV</Button>
          </div>
          {rangeReturns.length === 0 ? (
            <p className="text-sm text-slate-500">No returns in this range. Open a bill above and choose <span className="font-semibold">Return / refund</span> to record one.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rangeReturns.slice(0, 25).map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold text-slate-800">Order #{r.token} · {r.method.toUpperCase()}{r.restocked ? ' · restocked' : ''}</span>
                    <span className="block text-xs font-medium text-slate-500">{new Date(r.createdAt).toLocaleString('en-IN')} · {r.reason}{r.cashier ? ` · ${r.cashier}` : ''}</span>
                    <span className="block text-xs font-medium text-slate-600">{r.lines.map((l) => `${l.name} ${qtyText(l)}`).join(', ')}</span>
                  </span>
                  <span className="font-bold tabular-nums text-rose-700">−{money(r.refundAmount)}</span>
                  {bills.some((b) => b.id === r.billId) && (
                    <Button variant="ghost" className="min-h-[36px] px-2 text-xs" onClick={() => setSelBill(r.billId)}>Open bill</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">End-of-day report</h2>
              <p className="text-sm font-medium text-slate-500">Share the sales summary for this range by email or WhatsApp. Set recipients in Settings → End-of-day report.</p>
            </div>
            {sharedVia && <span className={`text-xs font-semibold ${sharedVia === 'email' ? 'text-blue-700' : 'text-green-700'}`}>Shared via {sharedVia === 'email' ? 'email' : 'WhatsApp'}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {settings.reportEmail ? (
              <Button onClick={() => shareToday('email')}><Mail size={17} aria-hidden="true" /> Email report</Button>
            ) : (
              <Button variant="secondary" disabled><Mail size={17} aria-hidden="true" /> Set email in Settings</Button>
            )}
            {settings.reportWhatsapp ? (
              <Button onClick={() => shareToday('whatsapp')}><Phone size={17} aria-hidden="true" /> WhatsApp report</Button>
            ) : (
              <Button variant="secondary" disabled><Phone size={17} aria-hidden="true" /> Set WhatsApp in Settings</Button>
            )}
          </div>
          {settings.lastReportShared && <p className="mt-2 text-xs font-medium text-slate-500">Last shared: {settings.lastReportShared}</p>}
        </Card>

        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">Udhar outstanding · {money(owed)}</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={exportBills}><Download size={17} /> Bills CSV</Button>
              <Button variant="secondary" onClick={exportUdhar}><Download size={17} /> Udhar CSV</Button>
            </div>
          </div>
          {outstandingRecs.length === 0 && <p className="text-slate-500">No pending udhar. 🎉</p>}
          <ul className="divide-y divide-slate-100">
            {outstandingRecs.map((u) => {
              const due = udharOutstanding(u);
              const paid = u.paidAmount ?? 0;
              const msg = udharReminderMessage(u, settings.shopName, settings.upiId);
              const links = reminderLinks(u.phone, msg);
              return (
                <li key={u.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="font-bold">{u.name}</span>
                      <span className="block text-sm font-medium text-slate-500">
                        {u.phone || 'no phone'} · {new Date(u.createdAt).toLocaleDateString('en-IN')} · paid {money(paid)} of {money(u.amount)}
                        {u.lastRemindedAt ? ` · reminded ${new Date(u.lastRemindedAt).toLocaleDateString('en-IN')}` : ''}
                      </span>
                    </span>
                    <Badge tone="amber">Due {money(due)}</Badge>
                    <Button variant="secondary" onClick={() => { setPayFor(payFor === u.id ? null : u.id); setPayAmt(String(due / 100)); setPayMode('cash'); }}>Record payment</Button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {links ? (
                      <>
                        <a href={links.whatsapp} target="_blank" rel="noreferrer" onClick={() => void logUdharReminder(u.id, 'whatsapp', actor)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">
                          <MessageCircle size={16} aria-hidden="true" /> WhatsApp reminder
                        </a>
                        <a href={links.sms} onClick={() => void logUdharReminder(u.id, 'sms', actor)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                          <Phone size={16} aria-hidden="true" /> SMS reminder
                        </a>
                      </>
                    ) : <span className="text-xs font-medium text-slate-500">Add a phone number on the bill to send WhatsApp / SMS reminders.</span>}
                  </div>
                  {payFor === u.id && (
                    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
                      <label className="text-sm font-bold text-slate-600">Amount ₹<Input type="number" inputMode="decimal" min={0} step="0.5" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} className="mt-1 w-36" aria-label="Payment amount" /></label>
                      <div role="group" aria-label="Payment mode" className="flex gap-1">
                        {(['cash', 'upi'] as const).map((m) => (
                          <button key={m} type="button" onClick={() => setPayMode(m)} aria-pressed={payMode === m}
                            className={`min-h-[44px] rounded-lg px-3 text-sm font-bold ring-1 ring-slate-300 ${payMode === m ? 'bg-ink text-white' : 'bg-white text-slate-600'}`}>{m.toUpperCase()}</button>
                        ))}
                      </div>
                      <label className="text-sm font-bold text-slate-600">Note (optional)<Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="e.g. cash" className="mt-1 w-44" aria-label="Payment note" /></label>
                      <Button onClick={() => void doRecordPayment(u.id)}>Save payment</Button>
                      <Button variant="secondary" onClick={() => void recordUdharPayment(u.id, due, undefined, { mode: payMode, actor }).then((left) => { setPayFor(null); setToast(left <= 0 ? `${u.name} fully settled` : `Payment saved · ${money(left)} still due`); })}>Mark fully paid</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {udharAll.some((u) => u.settled) && (
            <p className="mt-2 text-sm font-medium text-slate-500">Settled records: {udharAll.filter((u) => u.settled).length} (see Udhar CSV for the full ledger)</p>
          )}
        </Card>

        <AuditCard />
        <p className="pb-4 text-center text-xs font-medium text-slate-400">Totals come from saved bills; top products are pre round-off. All data is stored locally on this device and backed up when Postgres sync is configured.</p>
      </div>
      <BillPrint bill={printBillState} settings={settings} />
    </main>
  );
}
