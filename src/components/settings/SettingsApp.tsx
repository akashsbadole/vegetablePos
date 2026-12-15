'use client';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import {
  DEFAULT_SETTINGS, type Rounding, type Settings, type VoiceLang, db, reseedMissing, seedProducts,
} from '@/lib/pos';
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives';

export default function SettingsApp() {
  const row = useLiveQuery(() => db.settings.get('app'), []);
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => { seedProducts(); }, []);
  useEffect(() => {
    if (row && !loaded) { setForm({ ...DEFAULT_SETTINGS, ...row.value }); setLoaded(true); }
  }, [row, loaded]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const save = async (patch: Partial<Settings>, msg: string) => {
    const next = { ...form, ...patch };
    setForm(next);
    await db.settings.put({ key: 'app', value: next });
    setToast(msg);
  };

  const selectCls = 'min-h-[44px] w-full rounded-lg px-2 font-semibold ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600';
  const rounds: { v: Rounding; l: string }[] = [{ v: 'none', l: 'Exact' }, { v: 'rupee', l: 'Nearest ₹1' }, { v: 'half', l: 'Nearest ₹0.50' }];

  if (!loaded) return <main className="grid min-h-[50dvh] flex-1 place-items-center text-xl font-bold text-slate-500">Loading settings…</main>;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Settings</h1>
        {toast && <div role="status" aria-live="polite" className="rounded-lg bg-brand-50 px-4 py-3 font-bold text-brand-700 ring-1 ring-brand-100">{toast}</div>}

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Shop</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Shop name"><Input value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} /></Field>
            <Field label="Shop UPI ID (for QR)"><Input value={form.upiId} placeholder="shop@upi" autoCapitalize="none" onChange={(e) => setForm({ ...form, upiId: e.target.value })} /></Field>
            <Field label="GSTIN (blank if unregistered)"><Input value={form.gstin} placeholder="22AAAAA0000A1Z5" autoCapitalize="characters" onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></Field>
            <Field label="Shop state (CGST/SGST vs IGST)"><Input value={form.shopState} placeholder="e.g. Maharashtra" onChange={(e) => setForm({ ...form, shopState: e.target.value })} /></Field>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-500">Fresh vegetables are generally GST-exempt; per-product HSN/GST rates are set on the Products page after your audit. With a GSTIN, bills print as Bill of Supply unless a line carries a GST rate.</p>
          <Button className="mt-3" onClick={() => void save({}, 'Shop settings saved')}>Save shop settings</Button>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Billing & printing</h2>
          <div className="text-sm font-bold text-slate-600">Bill rounding</div>
          <div className="mt-1 grid grid-cols-3 gap-2" role="group" aria-label="Bill rounding">
            {rounds.map((r) => (
              <button key={r.v} onClick={() => void save({ rounding: r.v }, 'Rounding saved')} aria-pressed={form.rounding === r.v} className={`min-h-[48px] rounded-lg text-sm font-bold ${form.rounding === r.v ? 'bg-ink text-white' : 'bg-slate-100 ring-1 ring-slate-300'}`}>{r.l}</button>
            ))}
          </div>
          <button onClick={() => void save({ autoPrint: !form.autoPrint }, 'Printing preference saved')} aria-pressed={form.autoPrint} className={`mt-3 flex min-h-[52px] w-full items-center justify-between rounded-lg px-3 font-bold ring-1 ring-slate-300 ${form.autoPrint ? 'bg-ink text-white' : 'bg-white'}`}>
            <span>Auto-print bill after checkout</span><Badge tone={form.autoPrint ? 'green' : 'slate'}>{form.autoPrint ? 'ON' : 'OFF'}</Badge>
          </button>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Voice</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Voice language">
              <select value={form.voiceLang} onChange={(e) => void save({ voiceLang: e.target.value as VoiceLang }, 'Voice language saved')} className={selectCls}>
                <option value="hi-IN">Hindi (हिन्दी)</option>
                <option value="mr-IN">Marathi (मराठी)</option>
                <option value="en-IN">English</option>
              </select>
            </Field>
            <div className="flex items-end">
              <button onClick={() => void save({ speak: !form.speak }, 'Voice preference saved')} aria-pressed={form.speak} className={`flex min-h-[48px] w-full items-center justify-between rounded-lg px-3 font-bold ring-1 ring-slate-300 ${form.speak ? 'bg-ink text-white' : 'bg-white'}`}>
                <span>Speak totals & tokens</span><Badge tone={form.speak ? 'green' : 'slate'}>{form.speak ? 'ON' : 'OFF'}</Badge>
              </button>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Data</h2>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-4 font-bold ring-1 ring-slate-300 hover:bg-slate-50">Export bills / udhar (Dashboard)</Link>
            <Link href="/products" className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-4 font-bold ring-1 ring-slate-300 hover:bg-slate-50">Import / export products</Link>
            <Button variant="secondary" onClick={() => void reseedMissing().then((n) => setToast(n ? `Reseeded ${n} sample product(s)` : 'Sample catalog already complete'))}>Reseed sample catalog (missing only)</Button>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-500">Everything works offline on this device; Postgres sync (if configured) is backup only and never blocks billing.</p>
        </Card>
      </div>
    </main>
  );
}
