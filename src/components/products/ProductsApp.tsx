'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileUp, Pencil, Plus, Power, Search, X } from 'lucide-react';
import {
  CATEGORIES, type CategoryId, type Product, type Unit, db, downloadCsv, isLowStock, money, qtyText, seedProducts, slugify,
} from '@/lib/pos';
import { PRODUCT_TEMPLATE_CSV, importCreateProduct, parseCsv, planProductImport, type ImportPlan } from '@/lib/csv';
import { Badge, Button, Card, Field, Input } from '@/components/ui/primitives';

const PAGE_SIZES = ['50', '100', 'all'] as const;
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
    if (!form.name.trim()) return setFormError('Name is required');
    if (!Number.isFinite(price) || price <= 0) return setFormError('Price must be a number greater than 0');
    const sku = form.sku.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(sku)) return setFormError('SKU must be 2–32 letters/digits/-/_');
    if (form.tracked && !(Number(form.stock) >= 0)) return setFormError('Stock must be 0 or more (in the product unit)');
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
        if (products.some((p) => p.sku === sku)) return setFormError(`SKU ${sku} already exists — edit that product instead`);
        const taken = new Set(products.map((p) => p.id));
        let id = slugify(sku); let n = 2;
        while (taken.has(id)) id = `${slugify(sku)}-${n++}`;
        await db.products.add({ id, sku, sort: (products.reduce((m, p) => Math.max(m, p.sort), -1) + 1), ...fields });
        setToast(`Created ${fields.name} (${sku})`);
      } else if (editing) {
        await db.products.update(editing.id, fields);
        setToast(`Updated ${fields.name}`);
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save product');
      return;
    }
    setEditing(null);
  };

  const toggleActive = async (p: Product) => {
    await db.products.update(p.id, { active: p.active === 0 ? 1 : 0, updatedAt: Date.now(), dirty: 1 });
    setToast(p.active === 0 ? `${p.name} reactivated on the counter` : `${p.name} deactivated — hidden from the counter`);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await f.text();
      // Plan against a fresh DB read, not the live-query closure: right after
      // navigation `products` may still be [] and every SKU would look "new".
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
    setToast(`Import done: ${created} created, ${updated} updated`);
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

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Products</h1>
            <p className="font-semibold text-slate-500">{products.length} products · {products.filter((p) => p.active !== 0).length} active on counter</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={downloadTemplate}><Download size={17} /> Template</Button>
            <Button variant="secondary" onClick={exportProducts}><Download size={17} /> Export CSV</Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}><FileUp size={17} /> Import CSV</Button>
            <Button onClick={openNew}><Plus size={17} /> Add product</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" aria-label="Import products CSV file" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        </div>
        {toast && <div role="status" aria-live="polite" className="rounded-lg bg-brand-50 px-4 py-3 font-bold text-brand-700 ring-1 ring-brand-100">{toast}</div>}

        <Card className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg px-3 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
            <Search size={18} className="text-slate-400" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, SKU, alias…" aria-label="Search products" className="min-h-[44px] w-full bg-transparent font-semibold outline-none" />
          </label>
          <select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} aria-label="Category filter" className={`${selectCls} w-auto`}>
            <option value="all">All categories</option>
            {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => <option key={c} value={c}>{CATEGORIES[c].label}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Status filter" className={`${selectCls} w-auto`}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="low">Low stock (≤ 0)</option>
          </select>
          <span className="text-sm font-semibold text-slate-500">{filtered.length} shown</span>
        </Card>

        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-[15px]">
            <thead><tr className="border-b border-slate-200 text-sm text-slate-500">
              <th className="px-4 py-3">Product</th><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Price</th><th className="px-4 py-3 text-right">Stock</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th>
            </tr></thead>
            <tbody>
              {pageRows.map((p) => (
                <tr key={p.id} className={`border-b border-slate-100 ${p.active === 0 ? 'opacity-55' : ''}`}>
                  <td className="px-4 py-2.5"><span className="font-bold"><span aria-hidden="true">{p.emoji} </span>{p.name}</span>{p.variantLabel && <span className="text-slate-500"> · {p.variantLabel}</span>}{p.description && <span className="block max-w-[280px] truncate text-sm font-medium text-slate-500">{p.description}</span>}</td>
                  <td className="px-4 py-2.5 font-mono text-sm">{p.sku}</td>
                  <td className="px-4 py-2.5"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${CATEGORIES[p.category].badge}`}><span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORIES[p.category].dot }} aria-hidden="true" />{CATEGORIES[p.category].label}</span></td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">{money(p.rate)}<span className="text-slate-500">/{p.unit}</span></td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.stockQty == null ? <span className="text-slate-400">untracked</span> : isLowStock(p) ? <Badge tone="red">{qtyText({ unit: p.unit, qty: p.stockQty })}</Badge> : qtyText({ unit: p.unit, qty: p.stockQty })}</td>
                  <td className="px-4 py-2.5">{p.active === 0 ? <Badge tone="slate">Inactive</Badge> : <Badge tone="green">Active</Badge>}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`}><Pencil size={17} /></Button>
                      <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => void toggleActive(p)} aria-label={`${p.active === 0 ? 'Activate' : 'Deactivate'} ${p.name}`}><Power size={17} /></Button>
                    </div>
                  </td>
                </tr>
              ))}
              {pageRows.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center font-semibold text-slate-500">No products match these filters.</td></tr>}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <span className="text-sm font-semibold text-slate-500">Showing {pageRows.length} of {filtered.length} · Page {page + 1} of {pageCount}</span>
            <div className="flex items-center gap-2">
              <label className="text-sm font-semibold text-slate-500">Per page
                <select value={pageSize} onChange={(e) => { setPageSize(e.target.value as typeof pageSize); setPage(0); }} aria-label="Rows per page" className="ml-1 min-h-[40px] rounded-lg px-2 font-semibold ring-1 ring-slate-300">
                  <option value="50">50</option><option value="100">100</option><option value="all">All</option>
                </select>
              </label>
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="secondary" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        </Card>
        <p className="text-sm font-medium text-slate-500">Stock is decremented automatically at checkout for tracked products (blank = untracked). Held carts do not reserve stock. Deactivated products disappear from the counter but stay in bill history.</p>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true" aria-label={editing === 'new' ? 'Add product' : `Edit ${editing.name}`}>
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{editing === 'new' ? 'Add product' : 'Edit product'}</h2>
              <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => setEditing(null)} aria-label="Close"><X size={20} /></Button>
            </div>
            {formError && <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{formError}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name *"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="SKU *"><Input value={form.sku} disabled={editing !== 'new'} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} placeholder="ONION-500G" className="font-mono" /></Field>
              <Field label="Category *">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as CategoryId })} className={selectCls}>
                  {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => <option key={c} value={c}>{CATEGORIES[c].label}</option>)}
                </select>
              </Field>
              <Field label="Unit *">
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value as Unit })} className={selectCls}>
                  <option value="kg">kg (by weight)</option><option value="bunch">bunch</option><option value="pc">piece</option>
                </select>
              </Field>
              <Field label={`Price ₹ per ${form.unit} *`}><Input type="number" inputMode="decimal" min={0} step="0.5" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
              <Field label="Emoji"><Input value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} /></Field>
              <div className="col-span-2"><Field label="Description"><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
              <label className="flex items-end gap-2 pb-2 font-bold"><input type="checkbox" checked={form.tracked} onChange={(e) => setForm({ ...form, tracked: e.target.checked })} className="h-5 w-5 accent-emerald-600" /> Track stock</label>
              <Field label={`Stock (in ${form.unit})`}><Input type="number" inputMode="decimal" min={0} step="0.25" disabled={!form.tracked} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder={form.tracked ? '0' : 'untracked'} /></Field>
              <Field label="Aliases (; separated)"><Input value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} placeholder="pyaz; kanda" /></Field>
              <Field label="HSN (optional)"><Input value={form.hsn} onChange={(e) => setForm({ ...form, hsn: e.target.value })} /></Field>
              <Field label="GST rate %"><Input type="number" inputMode="decimal" min={0} max={28} step="any" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} /></Field>
              {editing !== 'new' && (
                <label className="flex items-end gap-2 pb-2 font-bold"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-5 w-5 accent-emerald-600" /> Active on counter</label>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setEditing(null)}>Cancel</Button>
              <Button className="flex-1" onClick={() => void saveForm()}>Save product</Button>
            </div>
          </div>
        </div>
      )}

      {plan && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true" aria-label="CSV import preview">
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xl font-extrabold">Import preview</h2>
              <Button variant="ghost" className="min-h-[40px] px-2" onClick={() => setPlan(null)} aria-label="Close import preview"><X size={20} /></Button>
            </div>
            {plan.fileErrors.map((e) => <p key={e} role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 font-bold text-rose-700 ring-1 ring-rose-200">{e}</p>)}
            {plan.warnings.map((w) => <p key={w} className="mb-2 rounded-lg bg-amber-50 px-3 py-2 font-bold text-amber-800 ring-1 ring-amber-200">{w}</p>)}
            {counts && !plan.fileErrors.length && (
              <>
                <p className="mb-3 font-semibold text-slate-600">{counts.create} new · {counts.update} update{counts.update === 1 ? '' : 's'} by SKU · {counts.error} row(s) skipped with errors. Blank optional cells keep existing values on updates.</p>
                <div className="max-h-[46dvh] overflow-y-auto rounded-lg ring-1 ring-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-slate-50"><tr><th className="px-3 py-2">Line</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Details</th></tr></thead>
                    <tbody>
                      {plan.plans.slice(0, 300).map((r) => (
                        <tr key={`${r.line}-${r.sku}`} className="border-t border-slate-100">
                          <td className="px-3 py-1.5 tabular-nums">{r.line}</td>
                          <td className="px-3 py-1.5 font-mono">{r.sku || '—'}</td>
                          <td className="px-3 py-1.5">{r.action === 'error' ? <Badge tone="red">Skip</Badge> : r.action === 'create' ? <Badge tone="green">Create</Badge> : <Badge tone="amber">Update</Badge>}</td>
                          <td className="px-3 py-1.5">{r.data ? `${r.data.name} · ${money(r.data.rate)}/${r.data.unit}` : ''}{(r.errors.length > 0 || r.warnings.length > 0) && <span className="block font-semibold text-rose-700">{[...r.errors, ...r.warnings].join('; ')}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {plan.plans.length > 300 && <p className="px-3 py-2 text-sm font-semibold text-slate-500">Showing first 300 of {plan.plans.length} rows.</p>}
                </div>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" className="flex-1" onClick={() => setPlan(null)}>Cancel</Button>
                  <Button className="flex-1" disabled={counts.create + counts.update === 0} onClick={() => void applyImport()}>Confirm import</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
