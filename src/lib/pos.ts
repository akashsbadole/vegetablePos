import Dexie, { type Table } from 'dexie';
import { CATALOG } from './catalog';

export type Unit = 'kg' | 'bunch' | 'pc';
export type CategoryId = string;
export interface Category { id: string; name: string; dot: string; badge?: string; }
export type PaymentMode = 'cash' | 'upi' | 'udhar';
export type PayMode = PaymentMode | 'split';
export type Rounding = 'none' | 'rupee' | 'half';
export type DiscountKind = 'rupee' | 'percent';
export type OrderStatus = 'preparing' | 'ready' | 'delivered';

/** All money is integer paise. Quantity is integer milli-units (grams for kg, 1000 = 1 bunch/pc). */
export interface Product {
  id: string; sku: string; name: string; emoji: string; category: CategoryId; unit: Unit; rate: number; sort: number;
  updatedAt: number; dirty: 0 | 1; description?: string; stockQty?: number | null; active?: 0 | 1;
  variantLabel?: string; packQty?: number; hsn?: string; gstRate?: number; aliases?: string[]; barcode?: string;
  variants?: ProductVariant[];
}
export interface ProductVariant { label: string; rateDeltaPaise: number; packQty?: number; active: 0 | 1 }
export interface Line { pid: string; name: string; emoji: string; unit: Unit; rate: number; qty: number; variantLabel?: string; hsn?: string; gstRate?: number; category?: CategoryId }
export interface PaymentPart { mode: PaymentMode; amount: number; tendered?: number | null; ref?: string }
export interface Bill {
  id: string; token: number; day: string; createdAt: number; mode: PayMode; lines: Line[];
  subtotal: number; discount?: number; discountKind?: DiscountKind; discountValue?: number;
  roundOff: number; total: number; tendered: number | null;
  payments?: PaymentPart[]; status?: OrderStatus;
  customerName: string | null; customerPhone: string | null; synced: 0 | 1;
  taxTotal?: number; cgst?: number; sgst?: number; igst?: number;
  shopName?: string; gstin?: string;
  cashier?: string; interState?: boolean;
  voided?: 0 | 1; voidReason?: string; voidedAt?: number;
  counterId?: string; counterName?: string;
}
export interface Udhar { id: string; billId: string; name: string; phone: string; amount: number; paidAmount?: number; createdAt: number; settled: 0 | 1; settledAt: number | null; updatedAt: number; synced: 0 | 1; voided?: 0 | 1; lastRemindedAt?: number }
export interface UdharPayment { id: string; udharId: string; amount: number; createdAt: number; note?: string; mode?: 'cash' | 'upi'; synced?: 0 | 1 }
export const udharOutstanding = (u: Udhar): number => (u.voided === 1 ? 0 : Math.max(0, u.amount - (u.paidAmount ?? 0)));
export const isLowStock = (p: Product): boolean => p.stockQty != null && p.stockQty <= 0;
export const MAX_HELD = 20;
export interface Held { id: string; createdAt: number; lines: Line[]; name?: string; phone?: string; note?: string }
export type VoiceLang = 'hi-IN' | 'mr-IN' | 'en-IN';
export interface Settings {
  shopName: string; upiId: string; rounding: Rounding; voiceLang: VoiceLang; speak: boolean; gstin: string; shopState: string;
  autoPrint: boolean; catalogSeeded?: boolean; interState: boolean; paperSize: '80mm' | '58mm' | 'A4';
  reportEmail?: string; reportWhatsapp?: string; lastReportShared?: string;
  counterId?: string; counterName?: string; counterGroup?: string;
  sharedToken?: number; sharedTokenDay?: string;
  printerMode?: 'browser' | 'network'; printerHost?: string; printerPort?: number; openCashDrawer?: boolean;
  scaleBaud?: number;
  voiceMode?: 'tap' | 'hold';
}
export interface QueueOrder { id: string; token: number; status: OrderStatus; counterName?: string; createdAt: number }
export interface ReturnLine { pid: string; name: string; unit: Unit; qty: number; refund: number }
export interface ReturnRecord {
  id: string; billId: string; token: number; day: string; createdAt: number; lines: ReturnLine[];
  refundAmount: number; method: 'cash' | 'upi'; reason: string; restocked: boolean; cashier?: string; synced?: 0 | 1;
}
export interface ShiftClose {
  id: string; day: string; openedAt: number; closedAt: number; openingFloat: number; countedCash: number;
  expectedCash: number; difference: number; cashSales: number; upiSales: number; udharSales: number;
  cashRefunds: number; cashUdharPayments: number; totalSales: number; refunds: number; notes?: string; closedBy?: string; synced?: 0 | 1;
}
export interface StockAdjustment {
  id: string; pid: string; name: string; unit: Unit; kind: 'wastage' | 'count';
  qty: number; value: number; reason: string; note?: string; createdAt: number; actor?: string; synced?: 0 | 1;
  stockBefore?: number | null; stockAfter?: number | null;
}
export interface AuditEntry { id: string; ts: number; actor: string; action: string; entityId?: string; detail: string; synced?: 0 | 1 }
export interface PaymentIntent { id: string; billId?: string; amount: number; status: 'pending' | 'paid' | 'failed' | 'manual'; createdAt: number; paidAt?: number; providerRef?: string; synced?: 0 | 1 }
export interface CheckoutExtra {
  tendered?: number | null; name?: string; phone?: string; payments?: PaymentPart[]; upiRef?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'Sabzi Mandi', upiId: '', rounding: 'none', voiceLang: 'hi-IN', speak: true, gstin: '', shopState: '',
  autoPrint: false, interState: false, paperSize: '80mm', reportEmail: '', reportWhatsapp: '', lastReportShared: '',
  counterId: '', counterName: '', counterGroup: '', printerMode: 'browser', printerHost: '', printerPort: 9100,
  openCashDrawer: false, scaleBaud: 9600, voiceMode: 'tap',
};

export const DEFAULT_CATEGORIES: Record<string, { label: string; badge: string; tile: string; dot: string }> = {
  leafy: { label: 'Leafy Greens', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#059669' },
  staples: { label: 'Daily Staples', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#d97706' },
  roots: { label: 'Roots & Tubers', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#ea580c' },
  seasonal: { label: 'Seasonal', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#e11d48' },
  herbs: { label: 'Herbs & Spices', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#0d9488' },
};

export const categoryDot = (id: string): string => {
  const d = DEFAULT_CATEGORIES[id]?.dot;
  if (d) return d;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  return `hsl(${hue}, 70%, 50%)`;
};

export const categoryStyle = (id: string): { label: string; badge: string; dot: string } => {
  const d = DEFAULT_CATEGORIES[id];
  if (d) return { label: d.label, badge: d.badge, dot: d.dot };
  return { label: id, badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', dot: categoryDot(id) };
};

export const CATEGORIES = DEFAULT_CATEGORIES;

/** All known categories (defaults + user-created), sorted by name. */
export async function getCategories(): Promise<Category[]> {
  const rows = await db.categories.toArray();
  return rows.slice().sort((a, b) => a.name.localeCompare(b.name));
}

/** Create or update a category. */
export async function upsertCategory(cat: Category): Promise<void> {
  await db.categories.put({ id: cat.id, name: cat.name.trim(), dot: cat.dot, badge: cat.badge });
}

/** Delete a category (products using it keep the id as a free category). */
export async function deleteCategory(id: string): Promise<void> {
  await db.categories.delete(id);
}

/** Marathi counter labels (design), used only when voice language is Marathi. English name stays the accessible name. */
export const MR_LABELS: Record<string, string> = {
  Onion: 'कांदा', Potato: 'बटाटा', Tomato: 'टोमॅटो', Coriander: 'कोथिंबीर', 'Green Chilli': 'हिरवी मिरची',
  Ginger: 'आले', Garlic: 'लसूण', Spinach: 'पालक', 'Bhindi (Okra)': 'भेंडी', Cauliflower: 'फ्लॉवर',
  Cabbage: 'कोबी', Brinjal: 'वांगी', Carrot: 'गाजर', Lemon: 'लिंबू', Capsicum: 'शिमला मिरची',
  Beetroot: 'बीट', Radish: 'मुळा', 'Lauki (Bottle Gourd)': 'दुधी भोपळा', 'Green Peas': 'मटार',
  Cucumber: 'काकडी', 'Methi (Fenugreek)': 'मेथी', 'Shepu (Dill)': 'शेपू', 'Lal Math (Amaranth)': 'लाल माठ',
  Bathua: 'बथुआ', 'Sarson (Mustard Greens)': 'मोहरी पाला',
};

type PosDB = Dexie & {
  products: Table<Product, string>; bills: Table<Bill, string>; udhar: Table<Udhar, string>;
  udharPayments: Table<UdharPayment, string>;
  held: Table<Held, string>; settings: Table<{ key: string; value: Settings }, string>;
  returns: Table<ReturnRecord, string>; shifts: Table<ShiftClose, string>;
  stockAdjustments: Table<StockAdjustment, string>; audit: Table<AuditEntry, string>;
  paymentIntents: Table<PaymentIntent, string>; categories: Table<Category, string>;
};
export const db = new Dexie('veg-pos') as PosDB;
db.version(1).stores({ products: 'id,category,dirty', bills: 'id,day,synced', udhar: 'id,settled,synced', held: 'id,createdAt', settings: 'key' });
db.version(2).stores({ products: 'id,category,dirty', bills: 'id,day,synced', udhar: 'id,settled,synced', held: 'id,createdAt', settings: 'key' });
db.version(3).stores({ products: 'id,category,dirty,&sku', bills: 'id,day,synced', udhar: 'id,settled,synced', udharPayments: 'id,udharId,createdAt', held: 'id,createdAt', settings: 'key' })
  .upgrade(async (tx) => {
    await tx.table<Product, string>('products').toCollection().modify((p) => {
      p.sku ??= p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase();
      p.active ??= 1; p.stockQty ??= null;
    });
    await tx.table<Udhar, string>('udhar').toCollection().modify((u) => { u.paidAmount ??= u.settled ? u.amount : 0; });
  });
db.version(4).stores({
  products: 'id,category,dirty,&sku', bills: 'id,day,synced', udhar: 'id,settled,synced',
  udharPayments: 'id,udharId,createdAt', held: 'id,createdAt', settings: 'key',
  returns: 'id,billId,day,createdAt', shifts: 'id,day,closedAt',
  stockAdjustments: 'id,pid,createdAt', audit: 'id,ts,action,entityId', paymentIntents: 'id,billId,createdAt',
});
db.version(5).stores({
  products: 'id,category,dirty,&sku', bills: 'id,day,synced', udhar: 'id,settled,synced',
  udharPayments: 'id,udharId,createdAt', held: 'id,createdAt', settings: 'key',
  returns: 'id,billId,day,createdAt', shifts: 'id,day,closedAt',
  stockAdjustments: 'id,pid,createdAt', audit: 'id,ts,action,entityId', paymentIntents: 'id,billId,createdAt',
  categories: 'id,name',
}).upgrade(async (tx) => {
  const existing = await tx.table<Category>('categories').toArray();
  if (existing.length) return;
  const now = Date.now();
  await tx.table<Category>('categories').bulkAdd(Object.entries(DEFAULT_CATEGORIES).map(([id, c]) => ({
    id, name: c.label, dot: c.dot, badge: c.badge,
  })));
});

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const slugify = slug;

export async function reseedMissing(): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.products, async () => {
    const now = Date.now();
    const bySku = new Map((await db.products.toArray()).map((p) => [p.sku, p]));
    const missing = CATALOG.map((c, i) => ({ c, i })).filter(({ c }) => !bySku.has(slug(c.name).toUpperCase()));
    if (!missing.length) return;
    await db.products.bulkAdd(missing.map(({ c, i }) => ({
      id: slug(c.name), sku: slug(c.name).toUpperCase(), name: c.name, emoji: c.emoji, category: c.category, unit: c.unit,
      rate: c.rate, sort: i, updatedAt: now, dirty: 1 as const, active: 1 as const, stockQty: null,
      variantLabel: c.variantLabel, packQty: c.packQty, hsn: c.hsn, gstRate: c.gstRate ?? 0, aliases: c.aliases,
    })));
    added = missing.length;
  });
  return added;
}

export async function seedProducts(): Promise<void> {
  const row = await db.settings.get('app');
  if (row?.value.catalogSeeded) return;
  const count = await db.products.count();
  if (count > 0) {
    // Existing install (pre-flag): backfill identity fields, mark seeded, never resurrect.
    await db.transaction('rw', db.products, db.settings, async () => {
      await db.products.toCollection().modify((p) => {
        p.sku ??= slug(p.name).toUpperCase(); p.active ??= 1; p.stockQty ??= null;
      });
      await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS, ...(row?.value ?? {}), catalogSeeded: true } });
    });
    return;
  }
  await reseedMissing();
  const fresh = await db.settings.get('app');
  await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS, ...(fresh?.value ?? {}), catalogSeeded: true } });
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

export const today = (): string => new Date().toLocaleDateString('en-CA');
export const localDay = (ts: number): string => new Date(ts).toLocaleDateString('en-CA');
export const lineTotal = (l: { rate: number; qty: number }): number => Math.round((l.rate * l.qty) / 1000);
export const sumLines = (ls: Line[]): number => ls.reduce((s, l) => s + lineTotal(l), 0);
export const roundTotal = (p: number, m: Rounding): number => (m === 'rupee' ? Math.round(p / 100) * 100 : m === 'half' ? Math.round(p / 50) * 50 : p);
export const money = (p: number): string =>
  '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const unitLabel = (u: Unit): string => u;
export const qtyText = (l: { unit: Unit; qty: number }): string =>
  l.unit === 'kg' ? (l.qty < 1000 ? `${l.qty} g` : `${+(l.qty / 1000).toFixed(3)} kg`) : `${+(l.qty / 1000).toFixed(2)} ${l.unit}`;

/** ₹ amount (paise) -> milli-qty at a rate. Nearest milli-unit; the displayed line total is always lineTotal() of the result. */
export const amountToQty = (amountPaise: number, ratePaise: number): number =>
  ratePaise > 0 ? Math.min(Math.max(Math.round((amountPaise * 1000) / ratePaise), 0), 100000) : 0;

/** Discount amount in paise. `value` is percent (0–100) for percent discounts, or paise for rupee discounts. */
export function discountAmount(subtotal: number, kind: DiscountKind, value: number): number {
  if (!(subtotal > 0) || !(value > 0)) return 0;
  const cut = kind === 'percent' ? Math.round((subtotal * Math.min(100, value)) / 100) : Math.round(value);
  return Math.min(subtotal, Math.max(0, cut));
}

/** Parse the cashier's raw discount input into a normalised stored value + discount paise (never exceeds subtotal). */
export function discountFromInput(subtotal: number, kind: DiscountKind, raw: string): { discount: number; value: number } {
  const n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0 || !(subtotal > 0)) return { discount: 0, value: 0 };
  const value = kind === 'percent' ? Math.min(100, Math.round(n * 100) / 100) : Math.min(subtotal, Math.round(n * 100));
  return { discount: discountAmount(subtotal, kind, value), value };
}

/** Inclusive-price tax split. Intra-state: CGST = round(tax/2), SGST = remainder so cgst+sgst === taxTotal exactly. */
export function billTax(lines: Line[], interState = false, discount = 0): TaxSplit {
  const gross = sumLines(lines);
  const rawTax = lines.reduce((s, l) => s + lineTax(l), 0);
  const net = Math.max(0, gross - Math.min(Math.max(0, discount), gross));
  const taxTotal = gross > 0 && discount > 0 ? Math.round((rawTax * net) / gross) : rawTax;
  const cgst = interState ? 0 : Math.round(taxTotal / 2);
  return { taxable: net - taxTotal, taxTotal, cgst, sgst: interState ? 0 : taxTotal - cgst, igst: interState ? taxTotal : 0 };
}

export interface TaxSplit { taxable: number; taxTotal: number; cgst: number; sgst: number; igst: number }

/** Split-payment validation: applied amounts must be positive integers summing exactly to the bill total. */
export function validatePayments(payments: PaymentPart[], total: number): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(payments) || payments.length < 2) return { ok: false, error: 'Add at least two payment parts for a split payment' };
  let sum = 0;
  for (const p of payments) {
    if (p.mode !== 'cash' && p.mode !== 'upi' && p.mode !== 'udhar') return { ok: false, error: `Unknown payment mode: ${String((p as { mode?: unknown }).mode)}` };
    if (!Number.isInteger(p.amount) || p.amount <= 0) return { ok: false, error: 'Each split payment amount must be a positive rupee value' };
    if (p.mode === 'cash' && p.tendered != null && (!Number.isInteger(p.tendered) || p.tendered < p.amount)) {
      return { ok: false, error: 'Cash tendered is less than the cash amount' };
    }
    sum += p.amount;
  }
  if (sum !== total) return { ok: false, error: `Split payments add up to ${money(sum)} — need exactly ${money(total)}` };
  return { ok: true };
}

/** Tax included in a line's gross total, for lines whose stored gstRate is a % (0/undefined = exempt after audit). */
export const lineTax = (l: Line): number => {
  const r = l.gstRate ?? 0;
  return r > 0 ? Math.round((lineTotal(l) * r) / (100 + r)) : 0;
};

/** Cash change due on a bill. Split bills compute change only on their cash parts. */
export function billChange(b: Pick<Bill, 'mode' | 'total' | 'tendered' | 'payments'>): number {
  if (b.mode === 'split') {
    return (b.payments ?? []).reduce((s, p) => s + (p.mode === 'cash' ? Math.max(0, (p.tendered ?? p.amount) - p.amount) : 0), 0);
  }
  if (b.mode === 'cash' && b.tendered !== null && b.tendered !== undefined) return Math.max(0, b.tendered - b.total);
  return 0;
}

/** Exact barcode or SKU match (case-insensitive, scanner newlines trimmed). */
export function findByCode(products: Product[], code: string): Product | null {
  const c = code.trim().toLowerCase();
  if (!c) return null;
  return products.find((p) => (p.barcode ?? '').trim().toLowerCase() === c || p.sku.toLowerCase() === c) ?? null;
}

/** Dynamic UPI collect link with a transaction reference (tr) so receipts can be matched. */
export function upiPayUrl(upiId: string, shopName: string, amountPaise: number, ref?: string, note?: string): string {
  const q = new URLSearchParams({ pa: upiId, pn: shopName, am: (amountPaise / 100).toFixed(2), cu: 'INR' });
  if (ref) q.set('tr', ref);
  if (note) q.set('tn', note);
  return `upi://pay?${q.toString()}`;
}

export function billText(b: Bill, settings: Settings): string {
  const rows = [
    `${b.shopName ?? settings.shopName}`,
    ...(b.gstin ?? settings.gstin ? [`GSTIN: ${b.gstin ?? settings.gstin}`] : []),
    ...(b.voided === 1 ? ['*** VOID BILL ***'] : []),
    `Order #${b.token} · ${new Date(b.createdAt).toLocaleString('en-IN')}`,
    '---',
    ...b.lines.map((l) => `${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ''} ${qtyText(l)} x ${money(l.rate)}/${l.unit} = ${money(lineTotal(l))}`),
    '---',
    `Subtotal: ${money(b.subtotal)}`,
    ...((b.discount ?? 0) > 0 ? [`Discount${b.discountKind === 'percent' && b.discountValue ? ` (${b.discountValue}%)` : ''}: -${money(b.discount ?? 0)}`] : []),
    ...(b.roundOff ? [`Round-off: ${b.roundOff > 0 ? '+' : ''}${money(b.roundOff)}`] : []),
  ];
  if ((b.taxTotal ?? 0) > 0) {
    rows.push(`Taxable: ${money(b.subtotal - (b.discount ?? 0) - (b.taxTotal ?? 0))}`, ...(b.igst ? [`IGST: ${money(b.igst)}`] : [`CGST: ${money(b.cgst ?? 0)}`, `SGST: ${money(b.sgst ?? 0)}`]));
  } else if (b.gstin ?? settings.gstin) {
    rows.push('Bill of Supply — GST exempt (Nil rated)');
  }
  rows.push(`TOTAL: ${money(b.total)}`, `Mode: ${b.mode.toUpperCase()}`);
  if (b.counterName) rows.push(`Counter: ${b.counterName}`);
  if (b.payments?.length && (b.mode === 'split' || b.payments.some((p) => p.ref))) {
    rows.push(...b.payments.map((p) => `  ${p.mode.toUpperCase()}: ${money(p.amount)}${p.ref ? ` (${p.ref})` : ''}`));
  }
  if (b.mode === 'split') {
    const cash = (b.payments ?? []).filter((p) => p.mode === 'cash');
    if (cash.length) {
      const given = cash.reduce((s, p) => s + (p.tendered ?? p.amount), 0);
      const applied = cash.reduce((s, p) => s + p.amount, 0);
      if (given > applied) rows.push(`Cash tendered: ${money(given)}`, `Change: ${money(billChange(b))}`);
    }
  } else if (b.mode === 'cash' && b.tendered !== null && b.tendered !== undefined) {
    rows.push(`Tendered: ${money(b.tendered)}`, `Change: ${money(billChange(b))}`);
  }
  if (b.customerName) rows.push(`Customer: ${b.customerName}${b.customerPhone ? ` (${b.customerPhone})` : ''}`);
  if (b.status && b.status !== 'preparing') rows.push(`Status: ${b.status.toUpperCase()}`);
  return rows.join('\n');
}

export function downloadCsv(name: string, rows: unknown[][]): void {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Append an audit-log row. Never throws into billing paths; callers inside transactions add to db.audit directly. */
export async function logAudit(action: string, detail: string, actor?: string, entityId?: string): Promise<void> {
  try {
    await db.audit.add({ id: uid(), ts: Date.now(), actor: actor?.trim() || 'local', action, entityId, detail, synced: 0 });
  } catch { /* audit must never block billing */ }
}

/** Record a (partial) udhar payment in one transaction; flips settled when fully paid. Returns new outstanding. */
export async function recordUdharPayment(
  udharId: string, amountPaise: number, note?: string, opts?: { mode?: 'cash' | 'upi'; actor?: string },
): Promise<number> {
  let outstanding = 0;
  await db.transaction('rw', db.udhar, db.udharPayments, db.audit, async () => {
    const u = await db.udhar.get(udharId);
    if (!u) throw new Error('Udhar record not found');
    const due = udharOutstanding(u);
    const amt = Math.min(Math.max(Math.round(amountPaise), 0), due);
    if (amt <= 0) { outstanding = due; return; }
    const now = Date.now();
    await db.udharPayments.add({ id: uid(), udharId, amount: amt, createdAt: now, note: note || undefined, mode: opts?.mode ?? 'cash', synced: 0 });
    const paid = (u.paidAmount ?? 0) + amt;
    const settled = paid >= u.amount;
    await db.udhar.update(udharId, { paidAmount: paid, settled: settled ? 1 : 0, settledAt: settled ? now : u.settledAt, updatedAt: now, synced: 0 });
    outstanding = u.amount - paid;
    await db.audit.add({
      id: uid(), ts: now, actor: opts?.actor?.trim() || 'local', action: 'udhar-payment', entityId: udharId,
      detail: `${money(amt)} ${opts?.mode === 'upi' ? 'UPI' : 'cash'} from ${u.name}${note ? ` (${note})` : ''} · due ${money(outstanding)}`, synced: 0,
    });
  });
  return outstanding;
}

/** Void a bill: flag it (history kept), restore tracked stock, void its udhar record. Returns false if already voided/missing. */
export async function voidBill(billId: string, reason: string, actor?: string): Promise<boolean> {
  let done = false;
  await db.transaction('rw', db.bills, db.products, db.udhar, db.audit, async () => {
    const b = await db.bills.get(billId);
    if (!b || b.voided === 1) return;
    const now = Date.now();
    for (const l of b.lines) {
      const p = await db.products.get(l.pid);
      if (p && p.stockQty != null) await db.products.update(l.pid, { stockQty: p.stockQty + l.qty, updatedAt: now, dirty: 1 });
    }
    await db.bills.update(billId, { voided: 1, voidReason: reason.trim() || undefined, voidedAt: now, synced: 0 });
    await db.udhar.filter((u) => u.billId === billId).modify({ voided: 1, synced: 0, updatedAt: now });
    await db.audit.add({
      id: uid(), ts: now, actor: actor?.trim() || 'local', action: 'void', entityId: billId,
      detail: `Voided Order #${b.token} (${money(b.total)})${reason.trim() ? ` — ${reason.trim()}` : ''}`, synced: 0,
    });
    done = true;
  });
  return done;
}

export interface ReturnRequest { pid: string; qty: number }
export type ReturnPlan = { ok: true; lines: ReturnLine[]; refundAmount: number } | { ok: false; error: string };

/** Plan a full/partial return against the bill and prior returns without exceeding sold qty or paid value. */
export function planReturn(bill: Bill, requested: ReturnRequest[], existing: ReturnRecord[] = []): ReturnPlan {
  if (bill.voided === 1) return { ok: false, error: 'Voided bills cannot be returned' };
  const wanted = requested.filter((r) => r.qty > 0);
  if (!wanted.length) return { ok: false, error: 'Select at least one item quantity to return' };
  const prior = existing.filter((r) => r.billId === bill.id);
  const sold = new Map<string, { name: string; unit: Unit; rate: number; qty: number }>();
  for (const l of bill.lines) {
    const cur = sold.get(l.pid);
    if (cur) cur.qty += l.qty;
    else sold.set(l.pid, { name: l.name, unit: l.unit, rate: l.rate, qty: l.qty });
  }
  const returned = new Map<string, number>();
  for (const r of prior) for (const l of r.lines) returned.set(l.pid, (returned.get(l.pid) ?? 0) + l.qty);
  const seen = new Set<string>();
  const lines: ReturnLine[] = [];
  for (const req of wanted) {
    if (seen.has(req.pid)) return { ok: false, error: 'Duplicate item in return request' };
    seen.add(req.pid);
    const s = sold.get(req.pid);
    if (!s) return { ok: false, error: 'Item is not on this bill' };
    if (!Number.isInteger(req.qty) || req.qty <= 0) return { ok: false, error: 'Return quantity must be a positive whole unit' };
    const remaining = s.qty - (returned.get(req.pid) ?? 0);
    if (req.qty > remaining) return { ok: false, error: `Only ${qtyText({ unit: s.unit, qty: Math.max(0, remaining) })} of ${s.name} can still be returned` };
    lines.push({ pid: req.pid, name: s.name, unit: s.unit, qty: req.qty, refund: lineTotal({ rate: s.rate, qty: req.qty }) });
  }
  const base = lines.reduce((sum, l) => sum + l.refund, 0);
  const refunded = prior.reduce((sum, r) => sum + r.refundAmount, 0);
  const remainingValue = Math.max(0, bill.total - refunded);
  if (remainingValue <= 0) return { ok: false, error: 'This bill has already been fully refunded' };
  const ratio = bill.subtotal > 0 ? bill.total / bill.subtotal : 1;
  const refundAmount = Math.min(remainingValue, Math.max(0, Math.round(base * ratio)));
  if (refundAmount <= 0) return { ok: false, error: 'Nothing left to refund on this bill' };
  return { ok: true, lines, refundAmount };
}

/** Persist a structured return/refund transactionally, optionally restocking tracked products. */
export async function processReturn(
  billId: string, requested: ReturnRequest[], opts: { method: 'cash' | 'upi'; reason: string; restock: boolean; actor?: string },
): Promise<ReturnRecord> {
  let record: ReturnRecord | null = null;
  await db.transaction('rw', db.bills, db.returns, db.products, db.audit, async () => {
    const bill = await db.bills.get(billId);
    if (!bill) throw new Error('Bill not found');
    const prior = await db.returns.where('billId').equals(billId).toArray();
    const plan = planReturn(bill, requested, prior);
    if (!plan.ok) throw new Error(plan.error);
    const now = Date.now();
    record = {
      id: uid(), billId, token: bill.token, day: today(), createdAt: now, lines: plan.lines,
      refundAmount: plan.refundAmount, method: opts.method, reason: opts.reason.trim() || 'Customer return',
      restocked: opts.restock, cashier: opts.actor?.trim() || undefined, synced: 0,
    };
    await db.returns.add(record);
    if (opts.restock) {
      for (const l of plan.lines) {
        const p = await db.products.get(l.pid);
        if (p && p.stockQty != null) await db.products.update(l.pid, { stockQty: p.stockQty + l.qty, updatedAt: now, dirty: 1 });
      }
    }
    await db.audit.add({
      id: uid(), ts: now, actor: opts.actor?.trim() || 'local', action: 'return', entityId: billId,
      detail: `Refund ${money(plan.refundAmount)} on Order #${bill.token} via ${opts.method.toUpperCase()} · ${plan.lines.map((l) => `${l.name} ${qtyText(l)}`).join(', ')}${opts.restock ? ' · restocked' : ''}`, synced: 0,
    });
  });
  if (!record) throw new Error('Return failed');
  return record;
}

export interface ShiftSummary {
  day: string; bills: number; returns: number; openingFloat: number;
  cashSales: number; upiSales: number; udharSales: number; totalSales: number;
  refunds: number; cashRefunds: number; cashUdharPayments: number; expectedCash: number;
}

/** Compute drawer reconciliation for one business day from local records. */
export function computeShiftSummary(
  day: string, bills: Bill[], returns: ReturnRecord[], payments: UdharPayment[], openingFloat = 0,
): ShiftSummary {
  const dayBills = bills.filter((b) => b.day === day && b.voided !== 1);
  let cashSales = 0, upiSales = 0, udharSales = 0, totalSales = 0;
  for (const b of dayBills) {
    totalSales += b.total;
    if (b.payments?.length) {
      for (const p of b.payments) {
        if (p.mode === 'cash') cashSales += p.amount;
        else if (p.mode === 'upi') upiSales += p.amount;
        else udharSales += p.amount;
      }
    } else if (b.mode === 'cash') cashSales += b.total;
    else if (b.mode === 'upi') upiSales += b.total;
    else if (b.mode === 'udhar') udharSales += b.total;
  }
  const dayReturns = returns.filter((r) => r.day === day);
  const refunds = dayReturns.reduce((s, r) => s + r.refundAmount, 0);
  const cashRefunds = dayReturns.filter((r) => r.method === 'cash').reduce((s, r) => s + r.refundAmount, 0);
  const dayPayments = payments.filter((p) => localDay(p.createdAt) === day);
  const cashUdharPayments = dayPayments.reduce((s, p) => s + (p.mode === 'upi' ? 0 : p.amount), 0);
  const expectedCash = Math.round(openingFloat) + cashSales + cashUdharPayments - cashRefunds;
  return {
    day, bills: dayBills.length, returns: dayReturns.length, openingFloat: Math.round(openingFloat),
    cashSales, upiSales, udharSales, totalSales, refunds, cashRefunds, cashUdharPayments, expectedCash,
  };
}

/** Close the day/shift: snapshot reconciliation + audit entry into db.shifts. */
export async function closeShift(input: { day: string; openingFloat: number; countedCash: number; notes?: string; actor?: string }): Promise<ShiftClose> {
  let record: ShiftClose | null = null;
  await db.transaction('rw', db.bills, db.returns, db.udharPayments, db.shifts, db.audit, async () => {
    const [bills, returns, payments] = await Promise.all([
      db.bills.where('day').equals(input.day).toArray(),
      db.returns.where('day').equals(input.day).toArray(),
      db.udharPayments.toArray(),
    ]);
    const s = computeShiftSummary(input.day, bills, returns, payments, input.openingFloat);
    const now = Date.now();
    const countedCash = Math.max(0, Math.round(input.countedCash));
    const openedAt = new Date(`${input.day}T00:00:00`).getTime();
    record = {
      id: uid(), day: input.day, openedAt: Number.isFinite(openedAt) ? openedAt : now, closedAt: now,
      openingFloat: s.openingFloat, countedCash, expectedCash: s.expectedCash, difference: countedCash - s.expectedCash,
      cashSales: s.cashSales, upiSales: s.upiSales, udharSales: s.udharSales, cashRefunds: s.cashRefunds,
      cashUdharPayments: s.cashUdharPayments, totalSales: s.totalSales, refunds: s.refunds,
      notes: input.notes?.trim() || undefined, closedBy: input.actor?.trim() || undefined, synced: 0,
    };
    await db.shifts.add(record);
    await db.audit.add({
      id: uid(), ts: now, actor: input.actor?.trim() || 'local', action: 'shift-close', entityId: record.id,
      detail: `Day ${input.day} closed · expected ${money(s.expectedCash)} · counted ${money(countedCash)} · difference ${money(record.difference)}`, synced: 0,
    });
  });
  if (!record) throw new Error('Shift close failed');
  return record;
}

export type StockAdjustmentPlan =
  | { ok: true; delta: number; nextQty: number; value: number }
  | { ok: false; error: string };

/** Compute stock delta for wastage (qty = positive milli-units removed) or physical count (qty = counted milli-units). */
export function planStockAdjustment(product: Pick<Product, 'unit' | 'rate' | 'stockQty'>, kind: 'wastage' | 'count', qty: number): StockAdjustmentPlan {
  if (!Number.isInteger(qty) || qty < 0) return { ok: false, error: 'Quantity must be zero or more' };
  if (kind === 'wastage') {
    if (qty <= 0) return { ok: false, error: 'Wastage quantity must be greater than 0' };
    if (product.stockQty == null) return { ok: false, error: 'Turn on stock tracking for this product before recording wastage' };
    const nextQty = product.stockQty - qty;
    return { ok: true, delta: nextQty - product.stockQty, nextQty, value: Math.round((product.rate * (nextQty - product.stockQty)) / 1000) };
  }
  const nextQty = qty;
  const before = product.stockQty ?? 0;
  const delta = nextQty - before;
  return { ok: true, delta, nextQty, value: Math.round((product.rate * delta) / 1000) };
}

/** Record a wastage or stock-count adjustment, update product stock, and write audit trail. */
export async function recordStockAdjustment(input: {
  pid: string; kind: 'wastage' | 'count'; qty: number; reason: string; note?: string; actor?: string;
}): Promise<StockAdjustment> {
  let record: StockAdjustment | null = null;
  await db.transaction('rw', db.products, db.stockAdjustments, db.audit, async () => {
    const p = await db.products.get(input.pid);
    if (!p) throw new Error('Product not found');
    const plan = planStockAdjustment(p, input.kind, input.qty);
    if (!plan.ok) throw new Error(plan.error);
    const now = Date.now();
    record = {
      id: uid(), pid: p.id, name: p.name, unit: p.unit, kind: input.kind, qty: plan.delta, value: plan.value,
      reason: input.reason.trim() || (input.kind === 'wastage' ? 'Wastage' : 'Stock count'), note: input.note?.trim() || undefined,
      createdAt: now, actor: input.actor?.trim() || undefined, synced: 0, stockBefore: p.stockQty ?? null, stockAfter: plan.nextQty,
    };
    await db.stockAdjustments.add(record);
    await db.products.update(p.id, { stockQty: plan.nextQty, updatedAt: now, dirty: 1 });
    const sign = plan.delta >= 0 ? '+' : '−';
    await db.audit.add({
      id: uid(), ts: now, actor: input.actor?.trim() || 'local', action: input.kind === 'wastage' ? 'wastage' : 'stock-count', entityId: p.id,
      detail: `${p.name}: ${sign}${qtyText({ unit: p.unit, qty: Math.abs(plan.delta) })} · ${sign}${money(Math.abs(plan.value))}${record.reason ? ` — ${record.reason}` : ''}`, synced: 0,
    });
  });
  if (!record) throw new Error('Stock adjustment failed');
  return record;
}

/** Prefilled WhatsApp / SMS reminder text for an unpaid udhar. */
export function udharReminderMessage(u: Pick<Udhar, 'name' | 'amount' | 'paidAmount' | 'voided' | 'createdAt'>, shopName: string, upiId = ''): string {
  const due = udharOutstanding(u as Udhar);
  const date = new Date(u.createdAt).toLocaleDateString('en-IN');
  return `Namaste ${u.name}, gentle reminder from ${shopName}: ${money(due)} is pending on your udhar from ${date}.${upiId ? ` You can pay via UPI: ${upiId}.` : ''} Thank you!`;
}

/** Normalise an Indian mobile number for wa.me links (defaults 10-digit numbers to +91). */
export function waPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

/** Record a sent WhatsApp/SMS udhar reminder (timestamp + audit) without touching balances. */
export async function logUdharReminder(udharId: string, channel: 'whatsapp' | 'sms', actor?: string): Promise<Udhar | null> {
  const u = await db.udhar.get(udharId);
  if (!u) return null;
  const now = Date.now();
  await db.transaction('rw', db.udhar, db.audit, async () => {
    await db.udhar.update(udharId, { lastRemindedAt: now, updatedAt: now, synced: 0 });
    await db.audit.add({
      id: uid(), ts: now, actor: actor?.trim() || 'local', action: 'udhar-reminder', entityId: udharId,
      detail: `Reminder to ${u.name} via ${channel.toUpperCase()} · due ${money(udharOutstanding(u))}${u.phone ? ` (${u.phone})` : ''}`, synced: 0,
    });
  });
  return { ...u, lastRemindedAt: now, updatedAt: now, synced: 0 };
}

export function reminderLinks(phone: string, text: string): { whatsapp: string; sms: string } | null {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return null;
  return {
    whatsapp: `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}`,
    sms: `sms:${digits}?body=${encodeURIComponent(text)}`,
  };
}

/** Update order status on a bill and mark it for sync. */
export async function setBillStatus(billId: string, status: OrderStatus): Promise<Bill | null> {
  const b = await db.bills.get(billId);
  if (!b) return null;
  const updated: Bill = { ...b, status, synced: 0 };
  await db.bills.update(billId, { status, synced: 0 });
  return updated;
}

export interface BackupFile {
  app: 'veg-pos-backup'; version: 1; exportedAt: number;
  settings: Settings; products: Product[]; bills: Bill[]; udhar: Udhar[]; udharPayments: UdharPayment[];
  returns: ReturnRecord[]; shifts: ShiftClose[]; stockAdjustments: StockAdjustment[]; audit: AuditEntry[]; paymentIntents: PaymentIntent[];
}

/** Validate an unknown parsed JSON value as a backup file. Throws with a shop-readable message. */
export function parseBackup(input: unknown): BackupFile {
  const data = (typeof input === 'string' ? JSON.parse(input) : input) as Partial<BackupFile> | null;
  if (!data || typeof data !== 'object') throw new Error('Not a Veg POS backup file.');
  if (data.app !== 'veg-pos-backup') throw new Error('This file is not a Veg POS backup.');
  if (data.version !== 1) throw new Error(`Unsupported backup version: ${String(data.version)}`);
  for (const key of ['products', 'bills', 'udhar', 'udharPayments'] as const) {
    if (!Array.isArray(data[key])) throw new Error(`Backup is missing its ${key} list.`);
  }
  for (const key of ['returns', 'shifts', 'stockAdjustments', 'audit', 'paymentIntents'] as const) {
    if (data[key] !== undefined && !Array.isArray(data[key])) throw new Error(`Backup is missing its ${key} list.`);
  }
  if (!data.settings || typeof data.settings !== 'object') throw new Error('Backup is missing shop settings.');
  return {
    app: 'veg-pos-backup', version: 1, exportedAt: typeof data.exportedAt === 'number' ? data.exportedAt : 0,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings as Settings) },
    products: data.products as Product[], bills: data.bills as Bill[],
    udhar: data.udhar as Udhar[], udharPayments: data.udharPayments as UdharPayment[],
    returns: (data.returns ?? []) as ReturnRecord[], shifts: (data.shifts ?? []) as ShiftClose[],
    stockAdjustments: (data.stockAdjustments ?? []) as StockAdjustment[], audit: (data.audit ?? []) as AuditEntry[],
    paymentIntents: (data.paymentIntents ?? []) as PaymentIntent[],
  };
}

export async function exportBackup(): Promise<BackupFile> {
  const row = await db.settings.get('app');
  const [products, bills, udhar, udharPayments, returns, shifts, stockAdjustments, audit, paymentIntents] = await Promise.all([
    db.products.toArray(), db.bills.toArray(), db.udhar.toArray(), db.udharPayments.toArray(),
    db.returns.toArray(), db.shifts.toArray(), db.stockAdjustments.toArray(), db.audit.toArray(), db.paymentIntents.toArray(),
  ]);
  return {
    app: 'veg-pos-backup', version: 1, exportedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) },
    products, bills, udhar, udharPayments, returns, shifts, stockAdjustments, audit, paymentIntents,
  };
}

/** Replace all business tables with a validated backup in one transaction. Held carts + counter cart are untouched. */
export async function importBackup(data: BackupFile): Promise<{
  products: number; bills: number; udhar: number; udharPayments: number; returns: number; shifts: number;
  stockAdjustments: number; audit: number; paymentIntents: number;
}> {
  await db.transaction('rw', [
    db.products, db.bills, db.udhar, db.udharPayments, db.settings, db.returns, db.shifts,
    db.stockAdjustments, db.audit, db.paymentIntents,
  ], async () => {
    await Promise.all([
      db.products.clear(), db.bills.clear(), db.udhar.clear(), db.udharPayments.clear(), db.returns.clear(),
      db.shifts.clear(), db.stockAdjustments.clear(), db.audit.clear(), db.paymentIntents.clear(),
    ]);
    if (data.products.length) await db.products.bulkPut(data.products);
    if (data.bills.length) await db.bills.bulkPut(data.bills);
    if (data.udhar.length) await db.udhar.bulkPut(data.udhar);
    if (data.udharPayments.length) await db.udharPayments.bulkPut(data.udharPayments);
    if (data.returns?.length) await db.returns.bulkPut(data.returns);
    if (data.shifts?.length) await db.shifts.bulkPut(data.shifts);
    if (data.stockAdjustments?.length) await db.stockAdjustments.bulkPut(data.stockAdjustments);
    if (data.audit?.length) await db.audit.bulkPut(data.audit);
    if (data.paymentIntents?.length) await db.paymentIntents.bulkPut(data.paymentIntents);
    await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS, ...data.settings } });
  });
  return {
    products: data.products.length, bills: data.bills.length, udhar: data.udhar.length, udharPayments: data.udharPayments.length,
    returns: data.returns?.length ?? 0, shifts: data.shifts?.length ?? 0, stockAdjustments: data.stockAdjustments?.length ?? 0,
    audit: data.audit?.length ?? 0, paymentIntents: data.paymentIntents?.length ?? 0,
  };
}
