'use client';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import {
  DEFAULT_SETTINGS, type BackupFile, type Rounding, type Settings, type VoiceLang, db, exportBackup, importBackup, parseBackup, reseedMissing, seedProducts,
} from '@/lib/pos';
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives';

export default function SettingsApp() {
  const row = useLiveQuery(() => db.settings.get('app'), []);
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState('');
  const [backupPlan, setBackupPlan] = useState<BackupFile | null>(null);
  const [backupError, setBackupError] = useState('');
  const backupRef = useRef<HTMLInputElement>(null);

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

  const doExportBackup = async () => {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `veg-pos-backup-${new Date(data.exportedAt).toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setToast('Backup downloaded — keep it somewhere safe (pen-drive / cloud).');
  };

  const onBackupFile = async (f: File | undefined) => {
    if (!f) return;
    setBackupError('');
    try {
      setBackupPlan(parseBackup(await f.text()));
    } catch (e) {
      setBackupPlan(null);
      setBackupError(e instanceof SyntaxError ? 'That file is not valid JSON.' : e instanceof Error ? e.message : 'Could not read that backup file.');
    }
    if (backupRef.current) backupRef.current.value = '';
  };

  const confirmImport = async () => {
    if (!backupPlan) return;
    const counts = await importBackup(backupPlan);
    setBackupPlan(null);
    setToast(`Backup restored: ${counts.products} products · ${counts.bills} bills · ${counts.udhar} udhar · ${counts.udharPayments} payments.`);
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
          <h2 className="mb-3 text-lg font-extrabold">Counter & tokens</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Counter ID"><Input value={form.counterId ?? ''} placeholder="counter-1" autoCapitalize="none" onChange={(e) => setForm({ ...form, counterId: e.target.value })} /></Field>
            <Field label="Counter name"><Input value={form.counterName ?? ''} placeholder="Counter 1" onChange={(e) => setForm({ ...form, counterName: e.target.value })} /></Field>
            <Field label="Counter group"><Input value={form.counterGroup ?? ''} placeholder="shop-main" autoCapitalize="none" onChange={(e) => setForm({ ...form, counterGroup: e.target.value })} /></Field>
          </div>
          <Button className="mt-3" onClick={() => void save({}, 'Counter settings saved')}>Save counter settings</Button>
          <p className="mt-2 text-sm font-medium text-slate-500">Give every billing counter a unique Counter ID and the same Counter group. With Postgres sync enabled, counters in the same group share the day&apos;s token sequence through the server so two counters never hand out the same token. Without Postgres each browser numbers its own tokens from 101.</p>
          {form.sharedTokenDay && <p className="mt-1 text-xs font-semibold text-slate-500">Last shared token: #{form.sharedToken ?? 0} for {form.sharedTokenDay}</p>}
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
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Printer paper">
              <select value={form.paperSize ?? '80mm'} onChange={(e) => void save({ paperSize: e.target.value as Settings['paperSize'] }, 'Paper size saved')} className={selectCls}>
                <option value="80mm">80mm thermal</option>
                <option value="58mm">58mm thermal</option>
                <option value="A4">A4</option>
              </select>
            </Field>
            <div className="flex items-end">
              <button onClick={() => void save({ interState: !form.interState }, 'GST mode saved')} aria-pressed={!!form.interState} className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 font-bold ring-1 ring-slate-300 ${form.interState ? 'bg-ink text-white' : 'bg-white'}`}>
                <span>Inter-state billing (IGST)</span><Badge tone={form.interState ? 'green' : 'slate'}>{form.interState ? 'ON' : 'OFF'}</Badge>
              </button>
            </div>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-500">IGST applies when the buyer is in a different state than the shop. Leave OFF for normal within-state sales (CGST+SGST).</p>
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
          <div className="mt-3 text-sm font-bold text-slate-600">Voice button behaviour</div>
          <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="Voice input mode">
            {([{ v: 'tap', l: 'Tap to start / stop' }, { v: 'hold', l: 'Hold to talk' }] as const).map((m) => (
              <button key={m.v} onClick={() => void save({ voiceMode: m.v }, 'Voice mode saved')} aria-pressed={(form.voiceMode ?? 'tap') === m.v}
                className={`min-h-[48px] rounded-lg px-3 text-sm font-bold ${(form.voiceMode ?? 'tap') === m.v ? 'bg-ink text-white' : 'bg-slate-100 ring-1 ring-slate-300'}`}>{m.l}</button>
            ))}
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Hardware & receipt printing</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Print method">
              <select value={form.printerMode ?? 'browser'} onChange={(e) => void save({ printerMode: e.target.value as 'browser' | 'network' }, 'Print method saved')} className={selectCls}>
                <option value="browser">Browser (Ctrl+P / normal printer)</option>
                <option value="network">Network thermal (ESC/POS over TCP)</option>
              </select>
            </Field>
            <Field label="Printer host">
              <Input value={form.printerHost ?? ''} placeholder="192.168.1.50" autoCapitalize="none" onChange={(e) => setForm({ ...form, printerHost: e.target.value })} />
            </Field>
            <Field label="Printer port">
              <Input type="number" value={String(form.printerPort ?? 9100)} onChange={(e) => setForm({ ...form, printerPort: Number(e.target.value) || 9100 })} />
            </Field>
            <Field label="Weighing scale baud rate">
              <select value={String(form.scaleBaud ?? 9600)} onChange={(e) => void save({ scaleBaud: Number(e.target.value) || 9600 }, 'Scale baud rate saved')} className={selectCls}>
                <option value="9600">9600</option><option value="19200">19200</option><option value="38400">38400</option><option value="115200">115200</option>
              </select>
            </Field>
            <div className="flex items-end">
              <button onClick={() => void save({ openCashDrawer: !form.openCashDrawer }, 'Cash drawer preference saved')} aria-pressed={!!form.openCashDrawer} className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 font-bold ring-1 ring-slate-300 ${form.openCashDrawer ? 'bg-ink text-white' : 'bg-white'}`}>
                <span>Open cash drawer after print</span><Badge tone={form.openCashDrawer ? 'green' : 'slate'}>{form.openCashDrawer ? 'ON' : 'OFF'}</Badge>
              </button>
            </div>
          </div>
          <Button className="mt-3" onClick={() => void save({}, 'Printer settings saved')}>Save printer settings</Button>
          <p className="mt-2 text-sm font-medium text-slate-500">Network thermal sends ESC/POS bytes from the server to the configured host:port and pulses the cash drawer when enabled on cash bills; if the printer is unreachable, the bill falls back to the browser print dialog. Browser print works with any system printer. Electronic weighing scales use Web Serial in Chrome/Edge on desktop; connect from the weight pad (Scale button) using this baud rate.</p>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-extrabold">End-of-day report</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Report email (mailto recipient)"><Input value={form.reportEmail ?? ''} placeholder="you@example.com" autoCapitalize="none" onChange={(e) => setForm({ ...form, reportEmail: e.target.value })} /></Field>
            <Field label="Report WhatsApp number"><Input value={form.reportWhatsapp ?? ''} placeholder="+919876543210" autoCapitalize="none" onChange={(e) => setForm({ ...form, reportWhatsapp: e.target.value })} /></Field>
          </div>
          <Button className="mt-3" onClick={() => void save({ reportEmail: form.reportEmail, reportWhatsapp: form.reportWhatsapp }, 'Report recipients saved')}>Save report recipients</Button>
          <p className="mt-2 text-sm font-medium text-slate-500">Leave blank to fall back to clipboard. The dashboard offers one-tap email / WhatsApp sharing of the daily report at close of business.</p>
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-extrabold">Data</h2>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard" className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-4 font-bold ring-1 ring-slate-300 hover:bg-slate-50">Export bills / udhar (Dashboard)</Link>
            <Link href="/products" className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-4 font-bold ring-1 ring-slate-300 hover:bg-slate-50">Import / export products</Link>
            <Button variant="secondary" onClick={() => void reseedMissing().then((n) => setToast(n ? `Reseeded ${n} sample product(s)` : 'Sample catalog already complete'))}>Reseed sample catalog (missing only)</Button>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-500">Everything works offline on this device; Postgres sync (if configured) is backup only and never blocks billing. This counter holds the live data — take a full backup regularly and after day-close; a browser-data wipe without one loses unsynced bills.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void doExportBackup()}>Export full backup (JSON)</Button>
            <Button variant="secondary" onClick={() => backupRef.current?.click()}>Import backup…</Button>
            <input ref={backupRef} type="file" accept="application/json,.json" className="hidden" aria-label="Import backup file" onChange={(e) => void onBackupFile(e.target.files?.[0])} />
          </div>
          {backupError && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{backupError}</p>}
          {backupPlan && (
            <div className="mt-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
              <p className="font-semibold text-slate-700">
                Backup from {backupPlan.exportedAt ? new Date(backupPlan.exportedAt).toLocaleString('en-IN') : 'unknown date'} — {backupPlan.products.length} products · {backupPlan.bills.length} bills · {backupPlan.udhar.length} udhar · {backupPlan.udharPayments.length} payments.
              </p>
              <p className="mt-1 text-sm font-semibold text-red-700">Restoring replaces ALL current products, bills, udhar and settings on this device with the backup.</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setBackupPlan(null)}>Cancel</Button>
                <Button onClick={() => void confirmImport()}>Confirm restore</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
