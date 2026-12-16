'use client';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Search, User, Phone, Receipt, Clock, Play } from 'lucide-react';
import {
  type Bill, type Udhar, db, money, recordUdharPayment, udharOutstanding,
} from '@/lib/pos';
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives';

type CustomerKey = string;

interface CustomerRow {
  name: string; phone: string; totalSpent: number; orderCount: number; lastOrder: number | null;
  outstanding: number; udhar: Udhar[];
}

function normPhone(p: string | null | undefined): string { return (p ?? '').replace(/\D/g, ''); }

export default function CustomersApp() {
  const [q, setQ] = useState('');
  const [settling, setSettling] = useState<string | null>(null);
  const bills = useLiveQuery(() => db.bills.toArray(), []) ?? [];
  const udharAll = useLiveQuery(() => db.udhar.toArray(), []) ?? [];

  const customers = useMemo((): CustomerRow[] => {
    const byKey = new Map<CustomerKey, { name: string; phone: string; totalSpent: number; orderCount: number; lastOrder: number | null; udhar: Udhar[] }>();
    const addBill = (b: Bill) => {
      if (!b.customerName && !b.customerPhone) return;
      const phone = normPhone(b.customerPhone);
      const key = phone || b.customerName!;
      const cur = byKey.get(key) ?? { name: b.customerName || 'Walk-in', phone: b.customerPhone || '', totalSpent: 0, orderCount: 0, lastOrder: null, udhar: [] };
      cur.name = b.customerName || cur.name;
      cur.phone = b.customerPhone || cur.phone;
      cur.totalSpent += b.total;
      cur.orderCount += 1;
      if (!cur.lastOrder || b.createdAt > cur.lastOrder) cur.lastOrder = b.createdAt;
      byKey.set(key, cur);
    };
    for (const b of bills) addBill(b);
    for (const u of udharAll) {
      const phone = normPhone(u.phone);
      const key = phone || u.name;
      let cur = byKey.get(key);
      if (!cur) { cur = { name: u.name, phone: u.phone, totalSpent: 0, orderCount: 0, lastOrder: null, udhar: [] }; byKey.set(key, cur); }
      cur.udhar.push(u);
      if (u.createdAt > (cur.lastOrder ?? 0)) cur.lastOrder = u.createdAt;
    }
    return Array.from(byKey.values()).map((c) => ({
      ...c,
      outstanding: c.udhar.reduce((s, u) => s + udharOutstanding(u), 0),
    })).sort((a, b) => (b.lastOrder ?? 0) - (a.lastOrder ?? 0));
  }, [bills, udharAll]);

  const filtered = customers.filter((c) => {
    const n = q.trim().toLowerCase();
    return !n || c.name.toLowerCase().includes(n) || c.phone.toLowerCase().includes(n);
  });

  const settleCustomer = async (c: CustomerRow) => {
    setSettling(c.phone || c.name);
    try {
      for (const u of c.udhar) {
        const due = udharOutstanding(u);
        if (due > 0) await recordUdharPayment(u.id, due, `Settled via customer directory`);
      }
    } finally { setSettling(null); }
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Customers</h1>
            <p className="font-semibold text-slate-500">{customers.length} customer{customers.length === 1 ? '' : 's'} · {customers.filter((c) => c.outstanding > 0).length} with outstanding dues</p>
          </div>
          <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg px-3 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
            <Search size={17} className="text-slate-400 shrink-0" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or phone…" aria-label="Search customers" className="min-h-[44px] w-full bg-transparent font-semibold outline-none" />
          </div>
        </div>

        <Card className="overflow-hidden">
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 font-semibold">Customer</th><th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 text-right font-semibold">Total spent</th><th className="px-4 py-3 text-right font-semibold">Orders</th>
                <th className="px-4 py-3 font-semibold">Last order</th><th className="px-4 py-3 text-right font-semibold">Outstanding</th><th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.phone || c.name} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <User size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                      <div>
                        <span className="font-bold text-ink block">{c.name}</span>
                        <span className="text-xs text-slate-500">{c.phone || 'no phone'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500">{c.phone || '—'}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">{money(c.totalSpent)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600">{c.orderCount}</td>
                  <td className="px-4 py-3 text-right text-slate-500">{c.lastOrder ? new Date(c.lastOrder).toLocaleDateString('en-IN') : '—'}</td>
                  <td className="px-4 py-3 text-right">
                    {c.outstanding > 0 ? <Badge tone="red">{money(c.outstanding)} due</Badge> : <span className="text-xs text-green-700 font-semibold">Cleared</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.outstanding > 0 && (
                      <Button
                        variant="secondary"
                        className="min-h-[40px] px-2 text-[12px]"
                        disabled={settling === (c.phone || c.name)}
                        onClick={() => void settleCustomer(c)}
                        aria-label={`Settle outstanding ${money(c.outstanding)} for ${c.name}`}
                      >
                        {settling === (c.phone || c.name) ? <Play size={14} className="animate-spin shrink-0 mr-1" aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                        Settle
                      </Button>
                    )}
                    {c.outstanding === 0 && (
                      <Button variant="ghost" className="min-h-[40px] px-2 text-[12px] text-slate-500" disabled aria-label="No outstanding dues"><Receipt size={14} aria-hidden="true" /></Button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No customers match.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
        <p className="text-xs font-medium text-slate-400">Customers are derived from saved bills and udhar records. Tap Settle to record a full payment against outstanding udhar records for each customer (stock/bill history is unchanged).</p>
      </div>
    </main>
  );
}
