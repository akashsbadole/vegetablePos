import Dexie, { type Table } from 'dexie';

export type Unit = 'kg' | 'bunch' | 'pc';
export type CategoryId = 'leafy' | 'staples' | 'roots' | 'seasonal' | 'herbs';
export type PayMode = 'cash' | 'upi' | 'udhar';
export type Rounding = 'none' | 'rupee' | 'half';

/** All money is integer paise. Quantity is integer milli-units (grams for kg, 1000 = 1 bunch/pc). */
export interface Product { id: string; name: string; emoji: string; category: CategoryId; unit: Unit; rate: number; sort: number; updatedAt: number; dirty: 0 | 1 }
export interface Line { pid: string; name: string; emoji: string; unit: Unit; rate: number; qty: number }
export interface Bill {
  id: string; token: number; day: string; createdAt: number; mode: PayMode; lines: Line[];
  subtotal: number; roundOff: number; total: number; tendered: number | null;
  customerName: string | null; customerPhone: string | null; synced: 0 | 1;
}
export interface Udhar { id: string; billId: string; name: string; phone: string; amount: number; createdAt: number; settled: 0 | 1; settledAt: number | null; updatedAt: number; synced: 0 | 1 }
export interface Held { id: string; createdAt: number; lines: Line[] }
export type VoiceLang = 'hi-IN' | 'mr-IN' | 'en-IN';
export interface Settings { shopName: string; upiId: string; rounding: Rounding; voiceLang: VoiceLang; speak: boolean }

export const DEFAULT_SETTINGS: Settings = { shopName: 'Sabzi Mandi', upiId: '', rounding: 'none', voiceLang: 'hi-IN', speak: true };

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

const SEED: [string, string, CategoryId, Unit, number][] = [
  ['Onion', '🧅', 'staples', 'kg', 30], ['Potato', '🥔', 'roots', 'kg', 28], ['Tomato', '🍅', 'staples', 'kg', 40],
  ['Coriander', '🌿', 'herbs', 'bunch', 10], ['Green Chilli', '🌶️', 'herbs', 'kg', 80], ['Ginger', '🌰', 'herbs', 'kg', 120],
  ['Garlic', '🧄', 'herbs', 'kg', 200], ['Spinach', '🍃', 'leafy', 'bunch', 20], ['Bhindi (Okra)', '🟩', 'staples', 'kg', 60],
  ['Cauliflower', '🥦', 'seasonal', 'pc', 30], ['Cabbage', '🥬', 'leafy', 'pc', 25], ['Brinjal', '🍆', 'staples', 'kg', 50],
  ['Carrot', '🥕', 'roots', 'kg', 50], ['Lemon', '🍋', 'seasonal', 'pc', 5], ['Capsicum', '🫑', 'seasonal', 'kg', 80],
  ['Beetroot', '🟣', 'roots', 'kg', 40], ['Radish', '⚪', 'roots', 'kg', 30], ['Lauki (Bottle Gourd)', '🍈', 'staples', 'pc', 35],
  ['Green Peas', '🌱', 'seasonal', 'kg', 120], ['Cucumber', '🥒', 'seasonal', 'kg', 40],
];

export async function seedProducts(): Promise<void> {
  await db.transaction('rw', db.products, async () => {
    if (await db.products.count()) return;
    const now = Date.now();
    await db.products.bulkPut(SEED.map(([name, emoji, category, unit, rs], i) => ({
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name, emoji, category, unit,
      rate: rs * 100, sort: i, updatedAt: now, dirty: 1 as const,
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

export function downloadCsv(name: string, rows: unknown[][]): void {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
