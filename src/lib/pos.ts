import Dexie, { type Table } from 'dexie';
import { CATALOG } from './catalog';

export type Unit = 'kg' | 'bunch' | 'pc';
export type CategoryId = 'leafy' | 'staples' | 'roots' | 'seasonal' | 'herbs';
export type PayMode = 'cash' | 'upi' | 'udhar';
export type Rounding = 'none' | 'rupee' | 'half';

/** All money is integer paise. Quantity is integer milli-units (grams for kg, 1000 = 1 bunch/pc). */
export interface Product { id: string; name: string; emoji: string; category: CategoryId; unit: Unit; rate: number; sort: number; updatedAt: number; dirty: 0 | 1; variantLabel?: string; packQty?: number; hsn?: string; gstRate?: number; aliases?: string[] }
export interface Line { pid: string; name: string; emoji: string; unit: Unit; rate: number; qty: number; variantLabel?: string; hsn?: string; gstRate?: number }
export interface Bill {
  id: string; token: number; day: string; createdAt: number; mode: PayMode; lines: Line[];
  subtotal: number; roundOff: number; total: number; tendered: number | null;
  customerName: string | null; customerPhone: string | null; synced: 0 | 1;
  taxTotal?: number; cgst?: number; sgst?: number; igst?: number;
  shopName?: string; gstin?: string;
}
export interface Udhar { id: string; billId: string; name: string; phone: string; amount: number; createdAt: number; settled: 0 | 1; settledAt: number | null; updatedAt: number; synced: 0 | 1 }
export interface Held { id: string; createdAt: number; lines: Line[] }
export type VoiceLang = 'hi-IN' | 'mr-IN' | 'en-IN';
export interface Settings { shopName: string; upiId: string; rounding: Rounding; voiceLang: VoiceLang; speak: boolean; gstin: string; shopState: string; autoPrint: boolean }

export const DEFAULT_SETTINGS: Settings = { shopName: 'Sabzi Mandi', upiId: '', rounding: 'none', voiceLang: 'hi-IN', speak: true, gstin: '', shopState: '', autoPrint: false };

export const CATEGORIES: Record<CategoryId, { label: string; badge: string; tile: string }> = {
  leafy: { label: 'Leafy Greens', badge: 'bg-green-600 text-white', tile: 'border-green-600 bg-green-50' },
  staples: { label: 'Daily Staples', badge: 'bg-amber-400 text-black', tile: 'border-amber-500 bg-amber-50' },
  roots: { label: 'Roots & Tubers', badge: 'bg-orange-700 text-white', tile: 'border-orange-700 bg-orange-50' },
  seasonal: { label: 'Seasonal', badge: 'bg-rose-600 text-white', tile: 'border-rose-600 bg-rose-50' },
  herbs: { label: 'Herbs & Spices', badge: 'bg-teal-600 text-white', tile: 'border-teal-600 bg-teal-50' },
};

type PosDB = Dexie & {
  products: Table<Product, string>; bills: Table<Bill, string>; udhar: Table<Udhar, string>;
  held: Table<Held, string>; settings: Table<{ key: string; value: Settings }, string>;
};
export const db = new Dexie('veg-pos') as PosDB;
db.version(1).stores({ products: 'id,category,dirty', bills: 'id,day,synced', udhar: 'id,settled,synced', held: 'id,createdAt', settings: 'key' });
db.version(2).stores({ products: 'id,category,dirty', bills: 'id,day,synced', udhar: 'id,settled,synced', held: 'id,createdAt', settings: 'key' });

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function seedProducts(): Promise<void> {
  await db.transaction('rw', db.products, async () => {
    const now = Date.now();
    const existing = new Set(await db.products.toCollection().primaryKeys());
    const missing = CATALOG.map((c, i) => ({ c, i })).filter(({ c }) => !existing.has(slug(c.name)));
    if (!missing.length) return;
    await db.products.bulkAdd(missing.map(({ c, i }) => ({
      id: slug(c.name), name: c.name, emoji: c.emoji, category: c.category, unit: c.unit,
      rate: c.rate, sort: i, updatedAt: now, dirty: 1 as const,
      variantLabel: c.variantLabel, packQty: c.packQty, hsn: c.hsn, gstRate: c.gstRate ?? 0, aliases: c.aliases,
    })));
  });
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
