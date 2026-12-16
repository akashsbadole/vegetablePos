import Dexie, { type Table } from 'dexie';
import { CATALOG } from './catalog';

export type Unit = 'kg' | 'bunch' | 'pc';
export type CategoryId = 'leafy' | 'staples' | 'roots' | 'seasonal' | 'herbs';
export type PayMode = 'cash' | 'upi' | 'udhar';
export type Rounding = 'none' | 'rupee' | 'half';

/** All money is integer paise. Quantity is integer milli-units (grams for kg, 1000 = 1 bunch/pc). */
export interface Product {
  id: string; sku: string; name: string; emoji: string; category: CategoryId; unit: Unit; rate: number; sort: number;
  updatedAt: number; dirty: 0 | 1; description?: string; stockQty?: number | null; active?: 0 | 1;
  variantLabel?: string; packQty?: number; hsn?: string; gstRate?: number; aliases?: string[];
}
export interface Line { pid: string; name: string; emoji: string; unit: Unit; rate: number; qty: number; variantLabel?: string; hsn?: string; gstRate?: number; category?: CategoryId }
export interface Bill {
  id: string; token: number; day: string; createdAt: number; mode: PayMode; lines: Line[];
  subtotal: number; roundOff: number; total: number; tendered: number | null;
  customerName: string | null; customerPhone: string | null; synced: 0 | 1;
  taxTotal?: number; cgst?: number; sgst?: number; igst?: number;
  shopName?: string; gstin?: string;
  cashier?: string; interState?: boolean;
  voided?: 0 | 1; voidReason?: string; voidedAt?: number;
}
export interface Udhar { id: string; billId: string; name: string; phone: string; amount: number; paidAmount?: number; createdAt: number; settled: 0 | 1; settledAt: number | null; updatedAt: number; synced: 0 | 1; voided?: 0 | 1 }
export interface UdharPayment { id: string; udharId: string; amount: number; createdAt: number; note?: string }
export const udharOutstanding = (u: Udhar): number => (u.voided === 1 ? 0 : Math.max(0, u.amount - (u.paidAmount ?? 0)));
export const isLowStock = (p: Product): boolean => p.stockQty != null && p.stockQty <= 0;
export interface Held { id: string; createdAt: number; lines: Line[] }
export type VoiceLang = 'hi-IN' | 'mr-IN' | 'en-IN';
export interface Settings { shopName: string; upiId: string; rounding: Rounding; voiceLang: VoiceLang; speak: boolean; gstin: string; shopState: string; autoPrint: boolean; catalogSeeded?: boolean; interState: boolean; paperSize: '80mm' | '58mm' | 'A4'; reportEmail?: string; reportWhatsapp?: string; lastReportShared?: string }

export const DEFAULT_SETTINGS: Settings = { shopName: 'Sabzi Mandi', upiId: '', rounding: 'none', voiceLang: 'hi-IN', speak: true, gstin: '', shopState: '', autoPrint: false, interState: false, paperSize: '80mm', reportEmail: '', reportWhatsapp: '', lastReportShared: '' };

export const CATEGORIES: Record<CategoryId, { label: string; badge: string; tile: string; dot: string }> = {
  leafy: { label: 'Leafy Greens', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#059669' },
  staples: { label: 'Daily Staples', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#d97706' },
  roots: { label: 'Roots & Tubers', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#ea580c' },
  seasonal: { label: 'Seasonal', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#e11d48' },
  herbs: { label: 'Herbs & Spices', badge: 'bg-surface-container-lowest text-on-surface-variant ring-1 ring-outline-variant', tile: '', dot: '#0d9488' },
};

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

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const slugify = slug;

export async function reseedMissing(): Promise<number> {
  let added = 0;
  await db.transaction('rw', db.products, async () => {
    const now = Date.now();
    const existingSkus = new Set((await db.products.toCollection().primaryKeys()).map(String));
    const bySku = new Map((await db.products.toArray()).map((p) => [p.sku, p]));
    const missing = CATALOG.map((c, i) => ({ c, i })).filter(({ c }) => !bySku.has(slug(c.name).toUpperCase()));
    void existingSkus;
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

/** Tax included in a line's gross total, for lines whose stored gstRate is a % (0/undefined = exempt after audit). */
export const lineTax = (l: Line): number => {
  const r = l.gstRate ?? 0;
  return r > 0 ? Math.round((lineTotal(l) * r) / (100 + r)) : 0;
};

export interface TaxSplit { taxable: number; taxTotal: number; cgst: number; sgst: number; igst: number }

/** Inclusive-price tax split. Intra-state: CGST = round(tax/2), SGST = remainder so cgst+sgst === taxTotal exactly. */
export function billTax(lines: Line[], interState = false): TaxSplit {
  const gross = sumLines(lines);
  const taxTotal = lines.reduce((s, l) => s + lineTax(l), 0);
  const cgst = interState ? 0 : Math.round(taxTotal / 2);
  return { taxable: gross - taxTotal, taxTotal, cgst, sgst: interState ? 0 : taxTotal - cgst, igst: interState ? taxTotal : 0 };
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
    ...(b.roundOff ? [`Round-off: ${b.roundOff > 0 ? '+' : ''}${money(b.roundOff)}`] : []),
  ];
  if ((b.taxTotal ?? 0) > 0) {
    rows.push(`Taxable: ${money(b.subtotal - (b.taxTotal ?? 0))}`, ...(b.igst ? [`IGST: ${money(b.igst)}`] : [`CGST: ${money(b.cgst ?? 0)}`, `SGST: ${money(b.sgst ?? 0)}`]));
  } else if (b.gstin ?? settings.gstin) {
    rows.push('Bill of Supply — GST exempt (Nil rated)');
  }
  rows.push(`TOTAL: ${money(b.total)}`, `Mode: ${b.mode.toUpperCase()}`);
  if (b.mode === 'cash' && b.tendered !== null) rows.push(`Tendered: ${money(b.tendered)}`, `Change: ${money(Math.max(0, b.tendered - b.total))}`);
  if (b.customerName) rows.push(`Customer: ${b.customerName}${b.customerPhone ? ` (${b.customerPhone})` : ''}`);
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

/** Record a (partial) udhar payment in one transaction; flips settled when fully paid. Returns new outstanding. */
export async function recordUdharPayment(udharId: string, amountPaise: number, note?: string): Promise<number> {
  let outstanding = 0;
  await db.transaction('rw', db.udhar, db.udharPayments, async () => {
    const u = await db.udhar.get(udharId);
    if (!u) throw new Error('Udhar record not found');
    const due = udharOutstanding(u);
    const amt = Math.min(Math.max(Math.round(amountPaise), 0), due);
    if (amt <= 0) { outstanding = due; return; }
    const now = Date.now();
    await db.udharPayments.add({ id: uid(), udharId, amount: amt, createdAt: now, note: note || undefined });
    const paid = (u.paidAmount ?? 0) + amt;
    const settled = paid >= u.amount;
    await db.udhar.update(udharId, { paidAmount: paid, settled: settled ? 1 : 0, settledAt: settled ? now : u.settledAt, updatedAt: now, synced: 0 });
    outstanding = u.amount - paid;
  });
  return outstanding;
}

/** Void a bill: flag it (history kept), restore tracked stock, void its udhar record. Returns false if already voided/missing. */
export async function voidBill(billId: string, reason: string): Promise<boolean> {
  let done = false;
  await db.transaction('rw', db.bills, db.products, db.udhar, async () => {
    const b = await db.bills.get(billId);
    if (!b || b.voided === 1) return;
    const now = Date.now();
    for (const l of b.lines) {
      const p = await db.products.get(l.pid);
      if (p && p.stockQty != null) await db.products.update(l.pid, { stockQty: p.stockQty + l.qty, updatedAt: now, dirty: 1 });
    }
    await db.bills.update(billId, { voided: 1, voidReason: reason.trim() || undefined, voidedAt: now, synced: 0 });
    await db.udhar.filter((u) => u.billId === billId).modify({ voided: 1, synced: 0, updatedAt: now });
    done = true;
  });
  return done;
}

export interface BackupFile {
  app: 'veg-pos-backup'; version: 1; exportedAt: number;
  settings: Settings; products: Product[]; bills: Bill[]; udhar: Udhar[]; udharPayments: UdharPayment[];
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
  if (!data.settings || typeof data.settings !== 'object') throw new Error('Backup is missing shop settings.');
  return {
    app: 'veg-pos-backup', version: 1, exportedAt: typeof data.exportedAt === 'number' ? data.exportedAt : 0,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings as Settings) },
    products: data.products as Product[], bills: data.bills as Bill[],
    udhar: data.udhar as Udhar[], udharPayments: data.udharPayments as UdharPayment[],
  };
}

export async function exportBackup(): Promise<BackupFile> {
  const row = await db.settings.get('app');
  const [products, bills, udhar, udharPayments] = await Promise.all([
    db.products.toArray(), db.bills.toArray(), db.udhar.toArray(), db.udharPayments.toArray(),
  ]);
  return {
    app: 'veg-pos-backup', version: 1, exportedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) },
    products, bills, udhar, udharPayments,
  };
}

/** Replace all business tables with a validated backup in one transaction. Held carts + counter cart are untouched. */
export async function importBackup(data: BackupFile): Promise<{ products: number; bills: number; udhar: number; udharPayments: number }> {
  await db.transaction('rw', db.products, db.bills, db.udhar, db.udharPayments, db.settings, async () => {
    await db.products.clear(); await db.bills.clear(); await db.udhar.clear(); await db.udharPayments.clear();
    if (data.products.length) await db.products.bulkPut(data.products);
    if (data.bills.length) await db.bills.bulkPut(data.bills);
    if (data.udhar.length) await db.udhar.bulkPut(data.udhar);
    if (data.udharPayments.length) await db.udharPayments.bulkPut(data.udharPayments);
    await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS, ...data.settings } });
  });
  return { products: data.products.length, bills: data.bills.length, udhar: data.udhar.length, udharPayments: data.udharPayments.length };
}
