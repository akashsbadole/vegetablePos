'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileUp, Globe, Layout, List, Pencil, Plus, Power, Search, X } from 'lucide-react';
import {
  CATEGORIES, type CategoryId, type Product, type Unit, db, downloadCsv, isLowStock, money, qtyText, seedProducts, slugify,
} from '@/lib/pos';
import { PRODUCT_TEMPLATE_CSV, importCreateProduct, parseCsv, planProductImport, type ImportPlan } from '@/lib/csv';
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives';
import { LANG_LABELS, type ProductsLang, t } from '@/lib/products-i18n';

const PAGE_SIZES = ['50', '100', 'all'] as const;
const LANGS: ProductsLang[] = ['en-IN', 'hi-IN', 'mr-IN'];
type StatusFilter = 'all' | 'active' | 'inactive' | 'low';

interface FormState { name: string; sku: string; category: CategoryId; unit: Unit; price: string; emoji: string; description: string; stock: string; tracked: boolean; aliases: string; hsn: string; gstRate: string; active: boolean }
const emptyForm = (): FormState => ({ name: '', sku: '', category: 'staples', unit: 'kg', price: '', emoji: '🥬', description: '', stock: '', tracked: false, aliases: '', hsn: '', gstRate: '0', active: true });

export default function ProductsApp() {
  const allProducts = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const products = useMemo(() => [...allProducts].sort((a, b) => a.sort - b.sort), [allProducts]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | CategoryId>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>('all');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<ProductsLang>(() => {
    if (typeof window === 'undefined') return 'en-IN';
    const stored = localStorage.getItem('vpos.productsLang');
    if (stored === 'en-IN' || stored === 'hi-IN' || stored === 'mr-IN') return stored;
    return 'en-IN';
  });
  const tt = (key: string, params?: Record<string, string>): string => t(lang, key, params);

  useEffect(() => { seedProducts(); }, []);
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get('filter');
    if (f === 'low') setStatus('low');
  }, []);
  useEffect(() => { setPage(0); }, [q, cat, status]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return products.filter((p) =>
      (cat === 'all' || p.category === cat) &&
      (status === 'all' || (status === 'active' && p.active !== 0) || (status === 'inactive' && p.active === 0) || (status === 'low' && isLowStock(p))) &&
      (!needle || p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || (p.description ?? '').toLowerCase().includes(needle) || (p.aliases ?? []).some((a) => a.toLowerCase().includes(needle))));
  }, [products, q, cat, status]);
  const pageRows = useMemo(() => {
    if (pageSize === 'all') return filtered;
    const n = Number(pageSize);
    return filtered.slice(page * n, page * n + n);
  }, [filtered, page, pageSize]);
  const pageCount = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filtered.length / Number(pageSize)));

  const openNew = () => { setEditing('new'); setForm(emptyForm()); setFormError(''); };
  const openEdit = (p: Product) => {
    setEditing(p); setFormError('');
    setForm({
      name: p.name, sku: p.sku, category: p.category, unit: p.unit, price: String(p.rate / 100), emoji: p.emoji,
      description: p.description ?? '', stock: p.stockQty != null ? String(p.stockQty / 1000) : '', tracked: p.stockQty != null,
      aliases: (p.aliases ?? []).join('; '), hsn: p.hsn ?? '', gstRate: String(p.gstRate ?? 0), active: p.active !== 0,
    });
  };

  const saveForm = async () => {
    setFormError('');
    const price = Number(form.price);
    if (!form.name.trim()) return setFormError(tt('errName'));
    if (!Number.isFinite(price) || price <= 0) return setFormError(tt('errPrice'));
    const sku = form.sku.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(sku)) return setFormError(tt('errSKU'));
    if (form.tracked && !(Number(form.stock) >= 0)) return setFormError(tt('errStock'));
    const now = Date.now();
    const fields = {
      name: form.name.trim(), category: form.category, unit: form.unit, rate: Math.round(price * 100),
      emoji: [...form.emoji.trim()][0] ?? '🥬', description: form.description.trim() || undefined,
      stockQty: form.tracked ? Math.round(Number(form.stock) * 1000) : null,
      aliases: form.aliases.split(';').map((a) => a.trim()).filter(Boolean),
      hsn: form.hsn.trim() || undefined, gstRate: Number(form.gstRate) || 0,
      active: form.active ? 1 as const : 0 as const, updatedAt: now, dirty: 1 as const,
    };
    try {
      if (editing === 'new') {
        if (products.some((p) => p.sku === sku)) return setFormError(tt('errSKUExists', { sku }));
        const taken = new Set(products.map((p) => p.id));
        let id = slugify(sku); let n = 2;
        while (taken.has(id)) id = `${slugify(sku)}-${n++}`;
        await db.products.add({ id, sku, sort: (products.reduce((m, p) => Math.max(m, p.sort), -1) + 1), ...fields });
        setToast(tt('toastCreated', { name: fields.name, sku }));
      } else if (editing) {
        await db.products.update(editing.id, fields);
        setToast(tt('toastUpdated', { name: fields.name }));
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : tt('errSave'));
      return;
    }
    setEditing(null);
  };

  const toggleActive = async (p: Product) => {
    await db.products.update(p.id, { active: p.active === 0 ? 1 : 0, updatedAt: Date.now(), dirty: 1 });
    setToast(p.active === 0 ? tt('toastReactivated', { name: p.name }) : tt('toastDeactivated', { name: p.name }));
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await f.text();
      const existing = await db.products.toArray();
      setPlan(planProductImport(parseCsv(text), existing));
    } catch (e) {
      setPlan({ plans: [], fileErrors: [e instanceof Error ? e.message : 'Could not read that file'], warnings: [] });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const applyImport = async () => {
    if (!plan) return;
    const now = Date.now();
    let created = 0, updated = 0;
    const running = await db.products.toArray();
    let maxSort = running.reduce((m, p) => Math.max(m, p.sort), -1);
    await db.transaction('rw', db.products, async () => {
      for (const row of plan.plans) {
        if (row.action === 'error' || !row.data) continue;
        if (row.action === 'update' && row.existingId) {
          const existing = running.find((p) => p.id === row.existingId);
          if (!existing) continue;
          const patch: Partial<Product> = {
            name: row.data.name, category: row.data.category, unit: row.data.unit, rate: row.data.rate,
            updatedAt: now, dirty: 1,
          };
          if (row.data.description !== undefined) patch.description = row.data.description;
          if (row.data.stockQty !== undefined) patch.stockQty = row.data.stockQty;
          if (row.data.emoji !== undefined) patch.emoji = row.data.emoji;
          if (row.data.aliases !== undefined) patch.aliases = row.data.aliases;
          if (row.data.hsn !== undefined) patch.hsn = row.data.hsn;
          if (row.data.gstRate !== undefined) patch.gstRate = row.data.gstRate;
          await db.products.update(row.existingId, patch);
          Object.assign(existing, patch);
          updated++;
        } else if (row.action === 'create') {
          const p = importCreateProduct(row.data, running, ++maxSort, now);
          await db.products.add(p);
          running.push(p);
          created++;
        }
      }
    });
    setPlan(null);
    setToast(tt('toastImportDone', { created: String(created), updated: String(updated) }));
  };

  const downloadTemplate = () => {
    const blob = new Blob(['\uFEFF' + PRODUCT_TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'products-import-template.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const exportProducts = () => downloadCsv('products.csv', [
    ['name', 'sku', 'category', 'unit', 'price', 'description', 'stock', 'emoji', 'aliases', 'hsn', 'gstRate'],
    ...products.map((p) => [p.name, p.sku, CATEGORIES[p.category].label, p.unit, p.rate / 100, p.description ?? '', p.stockQty != null ? p.stockQty / 1000 : '', p.emoji, (p.aliases ?? []).join(';'), p.hsn ?? '', p.gstRate ?? 0]),
  ]);

  const counts = plan ? {
    create: plan.plans.filter((r) => r.action === 'create').length,
    update: plan.plans.filter((r) => r.action === 'update').length,
    error: plan.plans.filter((r) => r.action === 'error').length,
  } : null;

  const selectCls = 'min-h-[44px] w-full rounded-lg px-2 font-semibold ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600';
  const activeCount = products.filter((p) => p.active !== 0).length;
  const inactiveCount = products.filter((p) => p.active === 0).length;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-3 p-4 sm:p-6">
        {/* Header + stats */}
        <Card className="border-slate-200">
          <div className="p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 sm:gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <div className="shrink-0 flex items-center justify-center w-8 h-8 rounded-xl bg-brand-50 text-brand-600">
                    <Layout size={17} strokeWidth={2} aria-hidden="true" />
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold tracking-tight text-ink">{tt('pageTitle')}</h1>
                    <p className="text-sm text-slate-500">{products.length} {tt('subtitle', { n: String(products.length), active: String(activeCount) })}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="px-2 py-1 rounded bg-slate-100 text-slate-600 font-bold">{products.length}</span>
                  <span className="px-2 py-1 rounded bg-brand-50 text-brand-700 font-bold">{activeCount}</span>
                  <span className="px-2 py-1 rounded bg-slate-100 text-slate-600 font-bold">{inactiveCount}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end sm:justify-start">
                <Button variant="secondary" onClick={downloadTemplate}><Download size={16} /> {tt('btnTemplate')}</Button>
                <Button variant="secondary" onClick={exportProducts}><Download size={16} /> {tt('btnExport')}</Button>
                <Button variant="secondary" onClick={() => fileRef.current?.click()}><FileUp size={16} /> {tt('btnImport')}</Button>
                <Button onClick={openNew}><Plus size={16} /> {tt('btnAdd')}</Button>
                <div className="flex items-center gap-1.5">
                  <Globe size={15} className="text-slate-400 shrink-0" aria-hidden="true" />
                  <select
                    value={lang}
                    onChange={(e) => { const v = e.target.value as ProductsLang; setLang(v); localStorage.setItem('vpos.productsLang', v); }}
                    aria-label={tt('langLabel')}
                    className={selectCls}
                  >
                    {LANGS.map((v) => <option key={v} value={v}>{LANG_LABELS[v]}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </Card>
        {toast && <div role="status" aria-live="polite" className="rounded-lg bg-brand-50 px-4 py-3 font-bold text-brand-700 ring-1 ring-brand-100">{toast}</div>}

        {/* Filters */}
        <Card className="border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg px-3 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
              <Search size={17} className="text-slate-400 shrink-0" aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt('searchPlaceholder')} aria-label={tt('searchAria')} className="min-h-[44px] w-full bg-transparent font-semibold outline-none" />
            </div>
            <select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} aria-label={tt('catLabel')} className={`${selectCls} w-auto`}>
              <option value="all">{tt('catAll')}</option>
              {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => <option key={c} value={c}>{tt('cat.' + c)}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label={tt('statusLabel')} className={`${selectCls} w-auto`}>
              <option value="all">{tt('statusAll')}</option>
              <option value="active">{tt('statusActive')}</option>
              <option value="inactive">{tt('statusInactive')}</option>
              <option value="low">{tt('statusLow')}</option>
            </select>
            <span className="text-sm font-semibold text-slate-500">{filtered.length} {tt('shown')}</span>
          </div>
        </Card>

        {/* Product table */}
        <Card className="border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[14px]">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                <th className="px-4 py-2.5 font-semibold">{tt('tblProduct')}</th><th className="px-4 py-2.5 font-semibold">{tt('tblSKU')}</th><th className="px-4 py-2.5 font-semibold">{tt('tblCategory')}</th>
                <th className="px-4 py-2.5 text-right font-semibold">{tt('tblPrice')}</th><th className="px-4 py-2.5 text-right font-semibold">{tt('tblStock')}</th><th className="px-4 py-2.5 font-semibold">{tt('tblStatus')}</th><th className="px-4 py-2.5 text-right font-semibold">{tt('tblActions')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((p) => (
                  <tr key={p.id} className={`hover:bg-slate-50 transition-colors ${p.active === 0 ? 'opacity-60' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <span aria-hidden="true" className="text-lg shrink-0">{p.emoji}</span>
                        <div>
                          <span className="font-bold text-ink block">{p.name}</span>
                          {p.variantLabel && <span className="text-slate-500 text-xs">· {p.variantLabel}</span>}
                          {p.description && <span className="block max-w-[300px] truncate text-sm font-medium text-slate-500 mt-0.5">{p.description}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">{p.sku}</td>
                    <td className="px-4 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${CATEGORIES[p.category].badge}`}><span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORIES[p.category].dot }} aria-hidden="true" />{tt('cat.' + p.category)}</span></td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-ink">{money(p.rate)}<span className="text-slate-500 text-xs font-normal">/{tt('unit.' + p.unit)}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {p.stockQty == null ? <span className="text-slate-400">{tt('stockUntracked')}</span> : isLowStock(p) ? <Badge tone="red">{qtyText({ unit: p.unit, qty: p.stockQty })}</Badge> : <span className="text-slate-600 font-semibold">{qtyText({ unit: p.unit, qty: p.stockQty })}</span>}
                    </td>
                    <td className="px-4 py-3">{p.active === 0 ? <Badge tone="slate">{tt('badgeInactive')}</Badge> : <Badge tone="green">{tt('badgeActive')}</Badge>}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => openEdit(p)} aria-label={tt('actionEdit') + ' ' + p.name}><Pencil size={16} /></Button>
                        <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => void toggleActive(p)} aria-label={(p.active === 0 ? tt('actionActivate') : tt('actionDeactivate')) + ' ' + p.name}><Power size={16} /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {pageRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center">
                      <div className="inline-flex flex-col items-center gap-2">
                        <List size={28} className="text-slate-300 shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-slate-400">{tt('empty')}</span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-500">{tt('paging', { n: String(pageRows.length), total: String(filtered.length), page: String(page + 1), pages: String(pageCount) })}</span>
              <div className="flex items-center gap-2">
                <label className="text-sm font-semibold text-slate-500">{tt('perPage')}
                  <select value={pageSize} onChange={(e) => { setPageSize(e.target.value as typeof pageSize); setPage(0); }} aria-label="Rows per page" className="ml-1 min-h-[40px] rounded-lg px-2 font-semibold ring-1 ring-slate-300">
                    <option value="50">50</option><option value="100">100</option><option value="all">All</option>
                  </select>
                </label>
                <Button variant="secondary" className="px-2" disabled={page === 0} onClick={() => setPage(page - 1)}>{tt('btnPrev')}</Button>
                <Button variant="secondary" className="px-2" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>{tt('btnNext')}</Button>
              </div>
            </div>
          </div>
        </Card>
        <p className="text-xs font-medium text-slate-400">{tt('stockNote')}</p>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true" aria-label={editing === 'new' ? tt('modalAdd') : `${tt('modalEdit')} ${editing.name}`}>
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-ink">{editing === 'new' ? tt('modalAdd') : tt('modalEdit')}</h2>
                <p className="text-xs text-slate-500">{editing === 'new' ? tt('fieldName') : ''}</p>
              </div>
              <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => setEditing(null)} aria-label={tt('btnClose')}><X size={18} /></Button>
            </div>
            {formError && <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{formError}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label={tt('fieldName')}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label={tt('fieldSKU')}><Input value={form.sku} disabled={editing !== 'new'} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} placeholder="ONION-500G" className="font-mono" /></Field>
              <Field label={tt('fieldCategory')}>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as CategoryId })} className={selectCls}>
                  {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => <option key={c} value={c}>{tt('cat.' + c)}</option>)}
                </select>
              </Field>
              <Field label={tt('fieldUnit')}>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value as Unit })} className={selectCls}>
                  <option value="kg">{tt('unitKg')}</option><option value="bunch">{tt('unitBunch')}</option><option value="pc">{tt('unitPc')}</option>
                </select>
              </Field>
              <Field label={tt('fieldPrice', { unit: tt('unit.' + form.unit) })}><Input type="number" inputMode="decimal" min={0} step="0.5" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
              <Field label={tt('fieldEmoji')}><Input value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} /></Field>
              <div className="col-span-2"><Field label={tt('fieldDescription')}><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
              <label className="flex items-end gap-2 pb-2 font-bold text-sm"><input type="checkbox" checked={form.tracked} onChange={(e) => setForm({ ...form, tracked: e.target.checked })} className="h-5 w-5 accent-emerald-600" /> {tt('fieldTrackStock')}</label>
              <Field label={tt('fieldStock', { unit: tt('unit.' + form.unit) })}><Input type="number" inputMode="decimal" min={0} step="0.25" disabled={!form.tracked} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder={form.tracked ? '0' : tt('stockUntracked')} /></Field>
              <Field label={tt('fieldAliases')}><Input value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} placeholder="pyaz; kanda" /></Field>
              <Field label={tt('fieldHSN')}><Input value={form.hsn} onChange={(e) => setForm({ ...form, hsn: e.target.value })} /></Field>
              <Field label={tt('fieldGST')}><Input type="number" inputMode="decimal" min={0} max={28} step="any" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} /></Field>
              {editing !== 'new' && (
                <label className="flex items-end gap-2 pb-2 font-bold text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-5 w-5 accent-emerald-600" /> {tt('fieldActive')}</label>
              )}
            </div>
            <div className="mt-5 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setEditing(null)}>{tt('btnCancel')}</Button>
              <Button className="flex-1" onClick={() => void saveForm()}>{tt('btnSave')}</Button>
            </div>
          </div>
        </div>
      )}

      {plan && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true" aria-label={tt('dlgImportTitle')}>
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-ink">{tt('dlgImportTitle')}</h2>
              <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => setPlan(null)} aria-label={tt('btnClose')}><X size={18} /></Button>
            </div>
            {plan.fileErrors.map((e) => <p key={e} role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{e}</p>)}
            {plan.warnings.map((w) => <p key={w} className="mb-2 rounded-lg bg-amber-50 px-3 py-2 font-bold text-amber-800 ring-1 ring-amber-200">{w}</p>)}
            {counts && !plan.fileErrors.length && (
              <>
                <p className="mb-3 font-semibold text-slate-600">{counts.create} {tt('dlgNew')} · {counts.update} {tt('dlgUpdate')}{counts.update === 1 ? '' : 's'} by SKU · {counts.error} {tt('dlgSkipped')}. Blank optional cells keep existing values on updates.</p>
                <div className="max-h-[46dvh] overflow-y-auto rounded-lg ring-1 ring-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-slate-50"><tr><th className="px-3 py-2 text-xs font-semibold text-slate-500">Line</th><th className="px-3 py-2 text-xs font-semibold text-slate-500">SKU</th><th className="px-3 py-2 text-xs font-semibold text-slate-500">Action</th><th className="px-3 py-2 text-xs font-semibold text-slate-500">Details</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {plan.plans.slice(0, 300).map((r) => (
                        <tr key={`${r.line}-${r.sku}`} className="border-t border-slate-50/50">
                          <td className="px-3 py-2 tabular-nums text-xs text-slate-500">{r.line}</td>
                          <td className="px-3 py-2 font-mono text-xs">{r.sku || '—'}</td>
                          <td className="px-3 py-2">{r.action === 'error' ? <Badge tone="red">{tt('dlgSkipped')}</Badge> : r.action === 'create' ? <Badge tone="green">{tt('dlgNew')}</Badge> : <Badge tone="amber">{tt('dlgUpdate')}</Badge>}</td>
                          <td className="px-3 py-2 text-xs">{r.data ? `${r.data.name} · ${money(r.data.rate)}/${r.data.unit}` : ''}{(r.errors.length > 0 || r.warnings.length > 0) && <span className="block font-semibold text-rose-700 mt-0.5">{[...r.errors, ...r.warnings].join('; ')}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {plan.plans.length > 300 && <p className="px-3 py-2 text-sm font-semibold text-slate-500">{tt('dlgShowingFirst', { total: String(plan.plans.length) })}</p>}
                </div>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" className="flex-1" onClick={() => setPlan(null)}>{tt('btnCancel')}</Button>
                  <Button className="flex-1" disabled={counts.create + counts.update === 0} onClick={() => void applyImport()}>{tt('dlgConfirm')}</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
