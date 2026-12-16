'use client';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download } from 'lucide-react';
import { type Settings, closeShift, computeShiftSummary, db, downloadCsv, money, today } from '@/lib/pos';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';

const toPaise = (s: string): number => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};

export default function ShiftCard({ settings, actor }: { settings: Settings; actor?: string }) {
  const [day, setDay] = useState(() => today());
  const [openingRaw, setOpeningRaw] = useState('');
  const [countedRaw, setCountedRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const allBills = useLiveQuery(() => db.bills.toArray(), []) ?? [];
  const allReturns = useLiveQuery(() => db.returns.toArray(), []) ?? [];
  const allPayments = useLiveQuery(() => db.udharPayments.toArray(), []) ?? [];
  const shifts = useLiveQuery(() => db.shifts.orderBy('closedAt').reverse().toArray(), []) ?? [];

  const openingFloat = toPaise(openingRaw);
  const summary = useMemo(
    () => computeShiftSummary(day, allBills, allReturns, allPayments, openingFloat),
    [day, allBills, allReturns, allPayments, openingFloat],
  );
  const hasCount = countedRaw.trim() !== '';
  const counted = toPaise(countedRaw);
  const difference = counted - summary.expectedCash;
  const dayShifts = shifts.filter((s) => s.day === day);

  const closeDay = async () => {
    if (busy || !hasCount) return;
    setBusy(true); setError(''); setToast('');
    try {
      const rec = await closeShift({ day, openingFloat, countedCash: counted, notes: notes || undefined, actor });
      setToast(`Day ${rec.day} closed · expected ${money(rec.expectedCash)} · counted ${money(rec.countedCash)} · difference ${money(rec.difference)}`);
      setCountedRaw(''); setNotes('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not close the day');
    } finally { setBusy(false); }
  };

  const exportShifts = () => downloadCsv(`shifts-${today()}.csv`, [
    ['Day', 'Closed at', 'Opening float (₹)', 'Cash sales (₹)', 'UPI sales (₹)', 'Udhar sales (₹)', 'Cash refunds (₹)', 'Cash udhar payments (₹)', 'Expected cash (₹)', 'Counted cash (₹)', 'Difference (₹)', 'Total sales (₹)', 'Refunds (₹)', 'Closed by', 'Notes'],
    ...shifts.map((s) => [
      s.day, new Date(s.closedAt).toLocaleString('en-IN'), s.openingFloat / 100, s.cashSales / 100, s.upiSales / 100,
      s.udharSales / 100, s.cashRefunds / 100, s.cashUdharPayments / 100, s.expectedCash / 100, s.countedCash / 100,
      s.difference / 100, s.totalSales / 100, s.refunds / 100, s.closedBy ?? '', s.notes ?? '',
    ]),
  ]);

  const row = (label: string, value: number, sign = '', bold = false) => (
    <div className={`flex items-center justify-between py-1 ${bold ? 'border-t border-slate-200 pt-2 text-base font-extrabold text-ink' : 'text-sm font-semibold text-slate-600'}`}>
      <span>{label}</span><span className="tabular-nums">{sign}{money(value)}</span>
    </div>
  );

  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">Shift / day-close cash reconciliation</h2>
          <p className="text-sm font-medium text-slate-500">{settings.counterName ? `${settings.counterName} · ` : ''}Count the drawer at close and save a snapshot.</p>
        </div>
        <Button variant="secondary" onClick={exportShifts} disabled={!shifts.length}><Download size={17} /> Shifts CSV</Button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-bold text-slate-500">Business day
              <Input type="date" value={day} max={today()} onChange={(e) => { setDay(e.target.value || today()); setToast(''); setError(''); }} aria-label="Shift business day" className="mt-1" />
            </label>
            <label className="block text-xs font-bold text-slate-500">Opening float ₹
              <Input type="number" inputMode="decimal" min={0} step="1" value={openingRaw} onChange={(e) => setOpeningRaw(e.target.value)} placeholder="0" aria-label="Opening cash float" className="mt-1" />
            </label>
          </div>
          <div className="mt-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{summary.bills} bill{summary.bills === 1 ? '' : 's'} · {summary.returns} return{summary.returns === 1 ? '' : 's'}</p>
            {row('Cash sales', summary.cashSales)}
            {row('UPI sales', summary.upiSales)}
            {row('Udhar (credit) sales', summary.udharSales)}
            {row('Cash udhar repayments', summary.cashUdharPayments, '+')}
            {row('Cash refunds', summary.cashRefunds, '−')}
            {row('Opening float', summary.openingFloat, '+')}
            {row('Expected cash in drawer', summary.expectedCash, '', true)}
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-500">Counted cash in drawer ₹
            <Input type="number" inputMode="decimal" min={0} step="1" value={countedRaw} onChange={(e) => setCountedRaw(e.target.value)} placeholder="Enter physical cash count" aria-label="Counted cash" className="mt-1 min-h-[48px] text-lg font-bold" />
          </label>
          {hasCount && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-sm font-bold ring-1 ${difference === 0 ? 'bg-brand-50 text-brand-700 ring-brand-100' : difference > 0 ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-rose-50 text-rose-700 ring-rose-200'}`} role="status">
              {difference === 0 ? 'Drawer matches expected cash exactly.' : difference > 0 ? `Excess cash ${money(difference)} over expected.` : `Short cash ${money(-difference)} vs expected.`}
            </p>
          )}
          <label className="mt-2 block text-xs font-bold text-slate-500">Notes (optional)
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. change shortage, owner took ₹500" aria-label="Shift notes" className="mt-1" />
          </label>
          {dayShifts.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-amber-800">This day was already closed {dayShifts.length} time{dayShifts.length === 1 ? '' : 's'} — closing again saves a new snapshot.</p>
          )}
          {error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 ring-1 ring-rose-200">{error}</p>}
          <Button className="mt-2 w-full" disabled={busy || !hasCount || !day} onClick={() => void closeDay()}><Check size={17} /> {busy ? 'Closing…' : 'Close day / record shift'}</Button>
          <p className="mt-1 text-xs font-medium text-slate-500">Saved locally and pushed to Postgres on sync. Expected cash = float + cash sales + cash udhar repayments − cash refunds.</p>
        </div>
      </div>
      {toast && <p role="status" className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-bold text-brand-700 ring-1 ring-brand-100">{toast}</p>}
      {shifts.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-1 text-sm font-extrabold text-slate-600">Closed shifts</h3>
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
            {shifts.slice(0, 12).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-bold">{s.day}</span>
                  <span className="block text-xs font-medium text-slate-500">Closed {new Date(s.closedAt).toLocaleString('en-IN')}{s.closedBy ? ` by ${s.closedBy}` : ''}{s.notes ? ` · ${s.notes}` : ''}</span>
                </span>
                <span className="text-xs font-semibold text-slate-500">exp {money(s.expectedCash)} · counted {money(s.countedCash)}</span>
                <Badge tone={s.difference === 0 ? 'green' : s.difference > 0 ? 'amber' : 'red'}>
                  {s.difference === 0 ? 'match' : `${s.difference > 0 ? '+' : '−'}${money(Math.abs(s.difference))}`}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
