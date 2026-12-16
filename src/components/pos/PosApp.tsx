'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { BarChart3, Pencil, Plus, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import {
  CATEGORIES, DEFAULT_SETTINGS, MR_LABELS, type Bill, type CategoryId, type Held, type PayMode, type Product, type Settings,
  billTax, db, lineTotal, qtyText, roundTotal, seedProducts, sumLines, today, uid, money,
} from '@/lib/pos';
import { parseVoice, say, speak } from '@/lib/voice';
import { lineFromProduct, usePosStore } from '@/lib/store';
import VoiceBar from './VoiceBar';
import { syncNow, type SyncResult } from '@/lib/sync';
import ItemGrid from './ItemGrid';
import CartPanel from './CartPanel';
import BillPrint from './BillPrint';

export default function PosApp() {
  const { data: session } = useSession();
  const [day, setDay] = useState(today);
  const lines = usePosStore((s) => s.lines);
  const selected = usePosStore((s) => s.selected);
  const q = usePosStore((s) => s.query);
  const cat = usePosStore((s) => s.category);
  const editMode = usePosStore((s) => s.editMode);
  const toast = usePosStore((s) => s.toast);
  const recents = usePosStore((s) => s.recents);
  const setLines = usePosStore((s) => s.setLines);
  const addProduct = usePosStore((s) => s.addProduct);
  const clearCart = usePosStore((s) => s.clearCart);
  const setSelected = usePosStore((s) => s.selectLine);
  const setQ = usePosStore((s) => s.setQuery);
  const setCat = usePosStore((s) => s.setCategory);
  const setEditMode = usePosStore((s) => s.setEditMode);
  const setDrawer = usePosStore((s) => s.setDrawerOpen);
  const setToast = usePosStore((s) => s.setToast);
  const [online, setOnline] = useState(true);
  const [sync, setSync] = useState<SyncResult | 'syncing'>('ok');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [lastBill, setLastBill] = useState<Bill | null>(null);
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault(); document.getElementById('pos-search')?.focus();
      }
      if (e.key === 'Escape') { setDrawer(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setDrawer]);
  useEffect(() => { const t = setInterval(() => setDay(today()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast, setToast]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => { setOnline(true); runSync(); }, off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    runSync(); const t = setInterval(runSync, 30000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(t); };
  }, [runSync]);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    // SW fetch handler runtime-caches GETs; cache name lives only in public/sw.js.
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return activeProducts
      .filter((p) => (cat === 'all' || p.category === cat) && (!needle || p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || (p.description ?? '').toLowerCase().includes(needle) || (p.variantLabel ?? '').toLowerCase().includes(needle) || (p.aliases ?? []).some((a) => a.toLowerCase().includes(needle))))
      .sort((a, b) => a.sort - b.sort);
  }, [activeProducts, cat, q]);
  const recentProducts = useMemo(() => recents.map((id) => activeProducts.find((p) => p.id === id)).filter((p): p is Product => !!p), [recents, activeProducts]);
  // Design Quick Add row: frequent items at preset quantities, resolved against the live catalog (current rates).
  const quickAddItems = useMemo(() => [
    { name: 'Broccoli', qty: 1000, label: '1 pc' },
    { name: 'Red Capsicum', qty: 100, label: '100g' },
    { name: 'Zucchini', qty: 100, label: '100g' },
    { name: 'Yellow Capsicum', qty: 500, label: '500g' },
    { name: 'Moringa Leaves', qty: 1000, label: '1 bn' },
  ].map((q) => ({ ...q, product: activeProducts.find((p) => p.name === q.name) })).filter((q): q is typeof q & { product: Product } => !!q.product), [activeProducts]);
  const extraRecents = recentProducts.filter((p) => !quickAddItems.some((q) => q.product.id === p.id)).slice(0, 5);
  const displayName = (p: Product) => (settings.voiceLang === 'mr-IN' ? MR_LABELS[p.name] ?? p.name : p.name);
  const cartText = useMemo(() => Object.fromEntries(lines.map((l) => [l.pid, qtyText(l)])), [lines]);

  if (!products) return <div className="grid h-dvh place-items-center bg-surface font-display text-2xl font-bold">🥬 Opening counter…</div>;

  const clear = clearCart;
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
    // Fat-finger guard: confirm before tracked stock goes negative (offline billing still wins on confirm).
    const negative: string[] = [];
    for (const l of lines) {
      const p = await db.products.get(l.pid);
      if (p && p.stockQty != null && p.stockQty - l.qty < 0) negative.push(`${p.name} (stock ${qtyText({ unit: p.unit, qty: Math.max(0, p.stockQty) })})`);
    }
    if (negative.length && !window.confirm(`Selling more than tracked stock:\n${negative.join('\n')}\n\nContinue anyway?`)) return;
    const subtotal = sumLines(lines);
    const total = roundTotal(subtotal, settings.rounding);
    const tax = billTax(lines, settings.interState);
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
        cashier: session?.user?.email ?? session?.user?.name ?? undefined,
        interState: settings.interState || undefined,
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
          : [...next, lineFromProduct(p, it.qty)];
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

  const badge = !online ? { t: 'Offline · Saved on device', c: 'bg-hold-container text-on-hold-container', i: <WifiOff size={13} /> }
    : sync === 'syncing' ? { t: 'Online · Syncing…', c: 'bg-upi-container text-on-upi-container', i: <RefreshCw size={13} className="animate-spin" /> }
    : sync === 'nodb' ? { t: 'Online · Ready (local only)', c: 'bg-secondary-container text-on-secondary-container', i: <Wifi size={13} /> }
    : sync === 'auth' ? { t: 'Session expired · Sign in again', c: 'bg-hold-container text-on-hold-container', i: <WifiOff size={13} /> }
    : sync === 'error' ? { t: `Online · Sync retry${pending ? ` (${pending})` : ''}`, c: 'bg-hold-container text-on-hold-container', i: <Wifi size={13} /> }
    : { t: pending ? `Online · ${pending} pending` : 'Online · Ready', c: 'bg-secondary-container text-on-secondary-container', i: <Wifi size={13} /> };

  return (
    <>
    <div className="flex h-full min-h-0 flex-col bg-surface print:hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 pt-2">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${badge.c}`}>{badge.i}{badge.t}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-on-surface-variant short:hidden">{settings.shopName}</span>
        <button onClick={() => setEditMode(!editMode)} aria-pressed={editMode} className={`flex min-h-[40px] items-center gap-1.5 rounded px-3 text-sm font-semibold transition ${editMode ? 'bg-hold-container text-on-hold-container ring-1 ring-on-hold-container/40' : 'border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}>
          <Pencil size={16} aria-hidden="true" /><span>{editMode ? 'Done Editing' : 'Edit Rates'}</span>
        </button>
        <Link href="/dashboard" aria-label="Summary" className="flex min-h-[40px] items-center gap-1.5 rounded bg-inverse-surface px-3 text-sm font-headline font-semibold text-inverse-on-surface"><BarChart3 size={16} aria-hidden="true" /><span aria-hidden="true">Summary</span></Link>
      </div>
      {editMode && <div className="mt-2 shrink-0 bg-hold-container px-3 py-1 text-center text-sm font-bold text-on-hold-container">EDIT RATES MODE — type the new ₹ rate on any tile, then tap Done Editing</div>}
      {toast && <div role="status" aria-live="polite" className="fixed left-1/2 top-16 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-lg bg-secondary-container px-4 py-2 text-center text-base font-bold text-on-secondary-container shadow-lg ring-1 ring-outline-variant"><span>{toast}</span>{lastBill && <button onClick={() => printBill(lastBill)} className="min-h-[40px] shrink-0 rounded bg-primary px-3 text-sm font-bold text-on-primary">Print bill</button>}</div>}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="shrink-0 space-y-2">
            <VoiceBar lang={settings.voiceLang} speakOn={settings.speak} onLang={(l) => saveSettings({ voiceLang: l })} onSpeakToggle={() => saveSettings({ speak: !settings.speak })} onHeard={handleHeard}>
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded border border-outline-variant bg-surface-container-lowest px-3 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
              <Search size={18} className="shrink-0 text-on-surface-variant" aria-hidden="true" />
              <input id="pos-search" aria-label="Search vegetable" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vegetable…  ( / )" className="min-h-[44px] w-full bg-transparent text-[15px] font-medium outline-none placeholder:text-on-surface-variant" />
              <span className="hidden shrink-0 rounded bg-surface-container px-1.5 py-0.5 font-mono text-[11px] text-on-surface-variant sm:inline" aria-hidden="true">/</span>
            </label>
            </VoiceBar>
            <div className="flex flex-wrap items-center gap-1.5 short:flex-nowrap short:overflow-x-auto short:pb-1" role="group" aria-label="Produce categories">
              <button onClick={() => setCat('all')} aria-pressed={cat === 'all'} className={`min-h-[32px] shrink-0 rounded-full px-3 text-[13px] font-semibold transition ${cat === 'all' ? 'bg-inverse-surface text-inverse-on-surface' : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'}`}>All</button>
              {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => (
                <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className={`flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition ${CATEGORIES[c].badge} ${cat === c ? 'ring-2 ring-inverse-surface' : ''}`}><span className="h-2 w-2 rounded-full" style={{ background: CATEGORIES[c].dot }} aria-hidden="true" />{cat === c ? '✓ ' : ''}{CATEGORIES[c].label}</button>
              ))}
            </div>
          </div>
          {cat === 'all' && !q.trim() && (quickAddItems.length > 0 || extraRecents.length > 0) && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-md border border-outline-variant bg-surface-container-low px-2 py-1.5 short:hidden" aria-label="Quick add">
              <span className="pr-1 text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">Quick Add:</span>
              {quickAddItems.map((item) => (
                <button key={item.product.id} onClick={() => addProduct(item.product, item.qty, { openDrawerForKg: false })} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 text-[13px] font-semibold text-on-surface transition hover:border-primary">
                  <Plus size={14} className="text-primary" aria-hidden="true" /><span aria-hidden="true">{item.product.emoji}</span>{displayName(item.product)}
                  <span className="rounded bg-inverse-surface px-1.5 py-0.5 font-mono text-[11px] text-inverse-on-surface">{cartText[item.product.id] ?? item.label}</span>
                </button>
              ))}
              {extraRecents.map((p) => (
                <button key={p.id} onClick={() => addProduct(p)} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 text-[13px] font-semibold text-on-surface transition hover:border-primary">
                  <Plus size={14} className="text-primary" aria-hidden="true" /><span aria-hidden="true">{p.emoji}</span>{displayName(p)}{p.variantLabel ? ` ${p.variantLabel.replace(' pack', '')}` : ''}
                  {cartText[p.id] && <span className="rounded bg-inverse-surface px-1.5 py-0.5 font-mono text-[11px] text-inverse-on-surface">{cartText[p.id]}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="order-scroll min-h-0 flex-1 overflow-y-auto pb-24 md:pb-1">
            <ItemGrid products={list} editMode={editMode} cartText={cartText} lang={settings.voiceLang} onAdd={addProduct} onRate={updateRate} />
          </div>
        </main>
        <CartPanel
          held={held} onHold={hold} onResume={resume} nextToken={nextToken} settings={settings} onCheckout={checkout} checkoutBusy={checkoutBusy}
          onSpeakTotal={() => speak(say.total(settings.voiceLang, roundTotal(sumLines(lines), settings.rounding)), settings.voiceLang)} />
      </div>
    </div>
    <BillPrint bill={lastBill} settings={settings} />
    </>
  );
}
