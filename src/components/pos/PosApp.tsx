'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import { BarChart3, Pencil, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import {
  CATEGORIES, DEFAULT_SETTINGS, type Bill, type CategoryId, type Held, type Line, type PayMode, type Product, type Settings,
  billTax, db, lineTotal, qtyText, roundTotal, seedProducts, sumLines, today, uid, money,
} from '@/lib/pos';
import { parseVoice, say, speak } from '@/lib/voice';
import VoiceBar from './VoiceBar';
import { syncNow, type SyncResult } from '@/lib/sync';
import ItemGrid from './ItemGrid';
import CartPanel from './CartPanel';
import BillPrint from './BillPrint';

export default function PosApp() {
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Line[]>(() => {
    try { return JSON.parse(localStorage.getItem('vpos.cart') || '[]') as Line[]; } catch { return []; }
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | CategoryId>('all');
  const [editMode, setEditMode] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(true);
  const [sync, setSync] = useState<SyncResult | 'syncing'>('ok');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [lastBill, setLastBill] = useState<Bill | null>(null);
  const [recents, setRecents] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('vpos.recent') || '[]') as string[]; } catch { return []; }
  });
  const busy = useRef(false);
  const checkoutBusyRef = useRef(false);

  const products = useLiveQuery(() => db.products.orderBy('id').toArray(), []);
  const settingsRow = useLiveQuery(() => db.settings.get('app'), []);
  const held = useLiveQuery(() => db.held.orderBy('createdAt').toArray(), []) ?? [];
  const bills = useLiveQuery(() => db.bills.where('day').equals(day).toArray(), [day]) ?? [];
  const pending = useLiveQuery(async () =>
    (await db.bills.where('synced').equals(0).count()) + (await db.udhar.where('synced').equals(0).count()) + (await db.products.where('dirty').equals(1).count()), []) ?? 0;
  const activeProducts = useMemo(() => (products ?? []).filter((p) => p.active !== 0), [products]);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(settingsRow?.value ?? {}) };
  const nextToken = Math.max(100, ...bills.map((b) => b.token)) + 1;

  const printBill = useCallback((b: Bill) => {
    setLastBill(b);
    requestAnimationFrame(() => setTimeout(() => window.print(), 60));
  }, []);

  const runSync = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    busy.current = true; setSync('syncing');
    try { setSync(await syncNow()); } catch { setSync('error'); } finally { busy.current = false; }
  }, []);

  useEffect(() => { seedProducts(); }, []);
  useEffect(() => { localStorage.setItem('vpos.cart', JSON.stringify(lines)); }, [lines]);
  useEffect(() => { localStorage.setItem('vpos.recent', JSON.stringify(recents)); }, [recents]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault(); document.getElementById('pos-search')?.focus();
      }
      if (e.key === 'Escape') { setDrawer(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { const t = setInterval(() => setDay(today()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => { setOnline(true); runSync(); }, off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    runSync(); const t = setInterval(runSync, 30000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); };
  }, [runSync]);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
      const c = await caches.open('veg-pos-v1');
      const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && !u.includes('/api/'));
      await Promise.allSettled(urls.map((u) => c.add(u)));
    }).catch(() => undefined);
  }, []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return activeProducts
      .filter((p) => (cat === 'all' || p.category === cat) && (!needle || p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || (p.description ?? '').toLowerCase().includes(needle) || (p.variantLabel ?? '').toLowerCase().includes(needle) || (p.aliases ?? []).some((a) => a.toLowerCase().includes(needle))))
      .sort((a, b) => a.sort - b.sort);
  }, [activeProducts, cat, q]);
  const recentProducts = useMemo(() => recents.map((id) => activeProducts.find((p) => p.id === id)).filter((p): p is Product => !!p), [recents, activeProducts]);
  const cartText = useMemo(() => Object.fromEntries(lines.map((l) => [l.pid, qtyText(l)])), [lines]);

  if (!products) return <div className="grid h-dvh place-items-center text-2xl font-black">🥬 Opening counter…</div>;

  const addProduct = (p: Product) => {
    setLines((prev) => prev.some((l) => l.pid === p.id)
      ? prev.map((l) => (l.pid === p.id ? { ...l, qty: l.qty + 1000 } : l))
      : [...prev, { pid: p.id, name: p.name, emoji: p.emoji, unit: p.unit, rate: p.rate, qty: 1000, variantLabel: p.variantLabel, hsn: p.hsn, gstRate: p.gstRate ?? 0, category: p.category }]);
    setSelected(p.id);
    setRecents((prev) => [p.id, ...prev.filter((id) => id !== p.id)].slice(0, 8));
    if (p.unit === 'kg' && typeof window !== 'undefined' && window.innerWidth < 768) setDrawer(true);
  };
  const setQty = (pid: string, qty: number) => setLines((prev) => prev.map((l) => (l.pid === pid ? { ...l, qty } : l)));
  const remove = (pid: string) => { setLines((prev) => prev.filter((l) => l.pid !== pid)); if (selected === pid) setSelected(null); };
  const clear = () => { setLines([]); setSelected(null); };
  const updateRate = (id: string, rupees: number) => db.products.update(id, { rate: Math.round(rupees * 100), updatedAt: Date.now(), dirty: 1 });
  const saveSettings = (patch: Partial<Settings>) => db.settings.put({ key: 'app', value: { ...settings, ...patch } });

  const hold = async () => {
    if (!lines.length) { setToast('Nothing to hold — cart is empty'); return; }
    if (held.length >= 2) { setToast('Hold is full (2 held orders) — resume one first'); return; }
    await db.held.add({ id: uid(), createdAt: Date.now(), lines });
    clear();
    setToast(`Order held · ${held.length + 1} held`);
  };
  const resume = async (h: Held) => {
    await db.transaction('rw', db.held, async () => {
      await db.held.delete(h.id);
      if (lines.length) await db.held.add({ id: uid(), createdAt: Date.now(), lines });
    });
    setLines(h.lines); setSelected(null);
  };

  const checkout = async (mode: PayMode, extra: { tendered?: number | null; name?: string; phone?: string }) => {
    if (!lines.length || checkoutBusyRef.current) return;
    checkoutBusyRef.current = true; setCheckoutBusy(true);
    try {
    const subtotal = sumLines(lines);
    const total = roundTotal(subtotal, settings.rounding);
    const tax = billTax(lines);
    const d = today();
    let token = 0; let savedBill: Bill | null = null;
    await db.transaction('rw', db.bills, db.udhar, db.products, async () => {
      const existing = await db.bills.where('day').equals(d).toArray();
      token = Math.max(100, ...existing.map((b) => b.token)) + 1;
      const id = uid(), now = Date.now();
      for (const l of lines) {
        const p = await db.products.get(l.pid);
        if (p && p.stockQty != null) await db.products.update(l.pid, { stockQty: p.stockQty - l.qty, updatedAt: now, dirty: 1 });
      }
      savedBill = {
        id, token, day: d, createdAt: now, mode, lines, subtotal, roundOff: total - subtotal, total, tendered: extra.tendered ?? null,
        customerName: extra.name || null, customerPhone: extra.phone || null, synced: 0,
        taxTotal: tax.taxTotal, cgst: tax.cgst, sgst: tax.sgst, igst: tax.igst,
        shopName: settings.shopName, gstin: settings.gstin || undefined,
      };
      await db.bills.add(savedBill);
      if (mode === 'udhar') {
        await db.udhar.add({ id: uid(), billId: id, name: extra.name || 'Customer', phone: extra.phone || '', amount: total, paidAmount: 0, createdAt: now, settled: 0, settledAt: null, updatedAt: now, synced: 0 });
      }
    });
    clear(); setDrawer(false);
    if (savedBill) setLastBill(savedBill);
    setToast(`Order #${token} saved · ${money(total)} · ${mode.toUpperCase()}`);
    const change = mode === 'cash' && extra.tendered ? extra.tendered - total : 0;
    talk(say.order(settings.voiceLang, token, total) + (change > 0 ? '. ' + say.ret(settings.voiceLang, change) : ''));
    if (settings.autoPrint && savedBill) printBill(savedBill);
    runSync();
    } finally { checkoutBusyRef.current = false; setCheckoutBusy(false); }
  };

  const talk = (t: string) => { if (settings.speak) speak(t, settings.voiceLang); };
  const handleHeard = (alts: string[]): { ok: boolean; note: string } => {
    const lang = settings.voiceLang;
    const intents = parseVoice(alts, activeProducts);
    if (!intents.length) { talk(say.huh(lang)); return { ok: false, note: 'Not understood — try “2 kilo onion, 500 gram tomato”' }; }
    if (intents.some((i) => i.type === 'clear')) { clear(); talk(say.cleared(lang)); return { ok: true, note: 'Cart cleared' }; }
    if (intents.some((i) => i.type === 'hold')) { hold(); return { ok: true, note: 'Cart held' }; }
    let next = lines;
    const notes: string[] = [], spoken: string[] = [];
    for (const it of intents) {
      if (it.type === 'add') {
        const p = activeProducts.find((x) => x.id === it.pid);
        if (!p) continue;
        next = next.some((l) => l.pid === p.id)
          ? next.map((l) => (l.pid === p.id ? { ...l, qty: l.qty + it.qty } : l))
          : [...next, { pid: p.id, name: p.name, emoji: p.emoji, unit: p.unit, rate: p.rate, qty: it.qty, variantLabel: p.variantLabel, hsn: p.hsn, gstRate: p.gstRate ?? 0, category: p.category }];
        notes.push(`+ ${p.name} ${qtyText({ unit: p.unit, qty: it.qty })}`);
        spoken.push(say.item(lang, p.name, p.unit, it.qty, lineTotal({ rate: p.rate, qty: it.qty })));
        setSelected(p.id);
      } else if (it.type === 'remove') {
        const p = products.find((x) => x.id === it.pid);
        if (!p) continue;
        next = next.filter((l) => l.pid !== p.id);
        notes.push(`− ${p.name}`); spoken.push(`${say.removed(lang)} ${p.name}`);
        if (selected === p.id) setSelected(null);
      }
    }
    if (next !== lines) setLines(next);
    const total = roundTotal(sumLines(next), settings.rounding);
    talk([...spoken, say.total(lang, total)].join('. '));
    return { ok: true, note: `${notes.length ? notes.join(' · ') + ' · ' : ''}Total ${money(total)}` };
  };

  const badge = !online ? { t: 'Offline · Saved on device', c: 'bg-amber-300 text-black', i: <WifiOff size={16} /> }
    : sync === 'syncing' ? { t: 'Online · Syncing…', c: 'bg-sky-200 text-sky-900', i: <RefreshCw size={16} className="animate-spin" /> }
    : sync === 'nodb' ? { t: 'Online · Ready (local only)', c: 'bg-green-200 text-green-900', i: <Wifi size={16} /> }
    : sync === 'error' ? { t: `Online · Sync retry${pending ? ` (${pending})` : ''}`, c: 'bg-orange-200 text-orange-900', i: <Wifi size={16} /> }
    : { t: pending ? `Online · ${pending} pending` : 'Online · Ready', c: 'bg-green-200 text-green-900', i: <Wifi size={16} /> };

  return (
    <>
    <div className="flex h-full min-h-0 flex-col bg-slate-50 print:hidden">
      <header className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 shadow-sm short:py-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-extrabold leading-tight tracking-tight">🥬 {settings.shopName}</div>
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${badge.c}`}>{badge.i}{badge.t}</span>
        </div>
        <button onClick={() => setEditMode(!editMode)} className={`flex min-h-[52px] items-center gap-1.5 short:min-h-[44px] rounded-xl px-3 font-bold ${editMode ? 'bg-amber-400 text-black ring-2 ring-amber-600' : 'bg-slate-100 ring-1 ring-slate-300'}`}>
          <Pencil size={18} /><span className="hidden sm:inline">{editMode ? 'Done Editing' : "Edit Today's Rates"}</span><span className="sm:hidden">{editMode ? 'Done' : 'Rates'}</span>
        </button>
        <Link href="/dashboard" aria-label="Summary" className="flex min-h-[52px] items-center gap-1.5 short:min-h-[44px] rounded-xl bg-ink px-3 font-bold text-white shadow-sm"><BarChart3 size={18} /><span className="hidden sm:inline" aria-hidden="true">Summary</span></Link>
      </header>
      {editMode && <div className="shrink-0 bg-amber-300 px-3 py-1 text-center text-sm font-black">EDIT RATES MODE — type the new ₹ rate on any tile, then tap Done Editing</div>}
      {toast && <div role="status" aria-live="polite" className="fixed left-1/2 top-16 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-2xl bg-green-700 px-5 py-3 text-center text-lg font-black text-white shadow-xl"><span>{toast}</span>{lastBill && <button onClick={() => printBill(lastBill)} className="min-h-[44px] shrink-0 rounded-xl bg-white px-3 text-sm font-black text-green-800">Print bill</button>}</div>}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="shrink-0 space-y-1.5 p-2 pb-0">
            <VoiceBar lang={settings.voiceLang} speakOn={settings.speak} onLang={(l) => saveSettings({ voiceLang: l })} onSpeakToggle={() => saveSettings({ speak: !settings.speak })} onHeard={handleHeard}>
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-white px-3 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
              <Search size={18} />
              <input id="pos-search" aria-label="Search vegetable" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vegetable…  ( / )" className="min-h-[44px] w-full bg-transparent text-base font-semibold outline-none short:min-h-[40px]" />
            </label>
            </VoiceBar>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button onClick={() => setCat('all')} aria-pressed={cat === 'all'} className={`min-h-[40px] shrink-0 rounded-full px-3 text-sm font-bold short:min-h-[36px] ${cat === 'all' ? 'bg-ink text-white' : 'bg-white ring-1 ring-slate-300'}`}>All</button>
              {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => (
                <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold short:min-h-[36px] ${CATEGORIES[c].badge} ${cat === c ? 'ring-2 ring-ink' : 'opacity-75'}`}><span className="h-2 w-2 rounded-full" style={{ background: CATEGORIES[c].dot }} aria-hidden="true" />{cat === c ? '✓ ' : ''}{CATEGORIES[c].label}</button>
              ))}
            </div>
          </div>
          {cat === 'all' && !q.trim() && recentProducts.length > 0 && (
            <div className="flex shrink-0 gap-2 overflow-x-auto px-3 pt-2" aria-label="Recent items">
              {recentProducts.map((p) => (
                <button key={p.id} onClick={() => addProduct(p)} className="flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3 text-base font-extrabold ring-2 ring-slate-300 active:bg-slate-200">
                  <span aria-hidden="true">{p.emoji}</span>{p.name}{p.variantLabel ? ` ${p.variantLabel.replace(' pack', '')}` : ''}{cartText[p.id] && <span className="rounded-full bg-slate-900 px-1.5 text-xs font-black text-white">{cartText[p.id]}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto pb-24 md:pb-0">
            <ItemGrid products={list} editMode={editMode} cartText={cartText} onAdd={addProduct} onRate={updateRate} />
          </div>
        </main>
        <CartPanel lines={lines} selected={selected} onSelect={setSelected} onQty={setQty} onRemove={remove} onClear={clear}
          held={held} onHold={hold} onResume={resume} nextToken={nextToken} settings={settings} onCheckout={checkout} checkoutBusy={checkoutBusy} open={drawer} setOpen={setDrawer}
          onSpeakTotal={() => speak(say.total(settings.voiceLang, roundTotal(sumLines(lines), settings.rounding)), settings.voiceLang)} />
      </div>
    </div>
    <BillPrint bill={lastBill} settings={settings} />
    </>
  );
}
