'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, X } from 'lucide-react';
import { type Bill, type PayMode, type Rounding, type Settings, type Unit, db, downloadCsv, lineTotal, money, qtyText } from '@/lib/pos';

interface Props { open: boolean; onClose: () => void; bills: Bill[]; day: string; settings: Settings; onSettings: (patch: Partial<Settings>) => void }

const MODES: PayMode[] = ['cash', 'upi', 'udhar'];
const ROUNDS: { v: Rounding; l: string }[] = [{ v: 'none', l: 'Exact' }, { v: 'rupee', l: 'Nearest ₹1' }, { v: 'half', l: 'Nearest ₹0.50' }];

export default function SummaryDrawer({ open, onClose, bills, day, settings, onSettings }: Props) {
  const outstanding = useLiveQuery(() => db.udhar.where('settled').equals(0).toArray(), []) ?? [];
  if (!open) return null;

  const total = bills.reduce((s, b) => s + b.total, 0);
  const byMode = MODES.map((m) => ({ m, n: bills.filter((b) => b.mode === m).length, amt: bills.filter((b) => b.mode === m).reduce((s, b) => s + b.total, 0) }));
  const agg = new Map<string, { name: string; emoji: string; unit: Unit; qty: number; rev: number }>();
  bills.forEach((b) => b.lines.forEach((l) => {
    const a = agg.get(l.pid) ?? { name: l.name, emoji: l.emoji, unit: l.unit, qty: 0, rev: 0 };
    a.qty += l.qty; a.rev += lineTotal(l); agg.set(l.pid, a);
  }));
  const top = [...agg.values()].sort((a, b) => b.rev - a.rev).slice(0, 5);
  const owed = outstanding.reduce((s, u) => s + u.amount, 0);

  const exportBills = () => downloadCsv(`bills-${day}.csv`, [
    ['Token', 'Time', 'Mode', 'Items', 'Subtotal (₹)', 'Round-off (₹)', 'Total (₹)', 'Customer', 'Phone'],
    ...[...bills].sort((a, b) => a.token - b.token).map((b) => [
      b.token, new Date(b.createdAt).toLocaleTimeString('en-IN'), b.mode.toUpperCase(),
      b.lines.map((l) => `${l.name} ${qtyText(l)}`).join('; '), b.subtotal / 100, b.roundOff / 100, b.total / 100, b.customerName ?? '', b.customerPhone ?? '',
    ]),
  ]);
  const exportUdhar = async () => {
    const all = await db.udhar.toArray();
    downloadCsv(`udhar-ledger-${day}.csv`, [
      ['Date', 'Name', 'Phone', 'Amount (₹)', 'Status'],
      ...all.sort((a, b) => a.createdAt - b.createdAt).map((u) => [new Date(u.createdAt).toLocaleDateString('en-IN'), u.name, u.phone, u.amount / 100, u.settled ? 'PAID' : 'DUE']),
    ]);
  };
  const markPaid = (id: string) => { const now = Date.now(); return db.udhar.update(id, { settled: 1, settledAt: now, updatedAt: now, synced: 0 }); };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <div className="fixed right-0 top-0 z-50 h-dvh w-full max-w-md overflow-y-auto bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-2xl font-black">End-of-Day · {day}</h2>
          <button onClick={onClose} aria-label="Close" className="grid min-h-[52px] min-w-[52px] place-items-center rounded-xl bg-slate-200"><X /></button>
        </div>
        <div className="rounded-2xl bg-slate-900 p-4 text-white">
          <div className="text-sm font-bold opacity-70">TOTAL SALES</div>
          <div className="text-5xl font-black tabular-nums">{money(total)}</div>
          <div className="font-bold opacity-80">{bills.length} bill{bills.length === 1 ? '' : 's'}</div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {byMode.map(({ m, n, amt }) => (
            <div key={m} className="rounded-xl bg-slate-100 p-2 text-center">
              <div className="text-xs font-black text-slate-500">{m.toUpperCase()} ({n})</div>
              <div className="text-lg font-black tabular-nums">{money(amt)}</div>
            </div>
          ))}
        </div>
        <h3 className="mb-1 mt-4 text-lg font-black">Top-selling vegetables</h3>
        {top.length === 0 && <p className="text-slate-500">No sales yet today.</p>}
        {top.map((t, i) => (
          <div key={t.name} className="flex items-center gap-2 border-b py-2">
            <span className="w-5 font-black text-slate-400">{i + 1}</span><span className="text-2xl">{t.emoji}</span>
            <span className="flex-1 font-extrabold">{t.name}<span className="block text-sm font-bold text-slate-500">{qtyText(t)}</span></span>
            <span className="text-lg font-black tabular-nums">{money(t.rev)}</span>
          </div>
        ))}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={exportBills} className="flex min-h-[60px] items-center justify-center gap-2 rounded-xl bg-green-600 font-black text-white"><Download size={18} /> Bills CSV</button>
          <button onClick={exportUdhar} className="flex min-h-[60px] items-center justify-center gap-2 rounded-xl bg-rose-600 font-black text-white"><Download size={18} /> Udhar CSV</button>
        </div>
        <h3 className="mb-1 mt-5 text-lg font-black">Udhar due · {money(owed)}</h3>
        {outstanding.length === 0 && <p className="text-slate-500">No pending udhar.</p>}
        {outstanding.map((u) => (
          <div key={u.id} className="flex items-center gap-2 border-b py-2">
            <span className="flex-1 font-extrabold">{u.name}<span className="block text-sm font-bold text-slate-500">{u.phone || 'no phone'} · {new Date(u.createdAt).toLocaleDateString('en-IN')}</span></span>
            <span className="font-black tabular-nums">{money(u.amount)}</span>
            <button onClick={() => markPaid(u.id)} className="min-h-[52px] rounded-xl bg-green-600 px-3 font-black text-white">Paid</button>
          </div>
        ))}
        <h3 className="mb-1 mt-5 text-lg font-black">Settings</h3>
        <label className="block text-sm font-bold text-slate-600">Shop name
          <input defaultValue={settings.shopName} onBlur={(e) => onSettings({ shopName: e.target.value.trim() || settings.shopName })} className="mt-1 min-h-[52px] w-full rounded-xl px-3 text-lg font-bold ring-2 ring-slate-400" />
        </label>
        <label className="mt-2 block text-sm font-bold text-slate-600">Shop UPI ID (for QR)
          <input defaultValue={settings.upiId} placeholder="shop@upi" autoCapitalize="none" onBlur={(e) => onSettings({ upiId: e.target.value.trim() })} className="mt-1 min-h-[52px] w-full rounded-xl px-3 text-lg font-bold ring-2 ring-slate-400" />
        </label>
        <div className="mt-2 text-sm font-bold text-slate-600">Bill rounding</div>
        <div className="mt-1 grid grid-cols-3 gap-2 pb-8">
          {ROUNDS.map((r) => (
            <button key={r.v} onClick={() => onSettings({ rounding: r.v })} className={`min-h-[56px] rounded-xl text-sm font-black ${settings.rounding === r.v ? 'bg-slate-900 text-white' : 'bg-slate-200'}`}>{r.l}</button>
          ))}
        </div>
      </div>
    </>
  );
}
