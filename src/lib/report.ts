import { type Bill, type CategoryId, type PayMode, type Product, type Udhar, lineTotal, udharOutstanding } from './pos';

export interface DaySales { day: string; total: number; bills: number }
export interface ModeSplit { mode: PayMode; bills: number; amount: number }
export interface ProductSale { pid: string; name: string; emoji: string; unit: Bill['lines'][number]['unit']; qty: number; revenue: number }
export interface CategorySale { category: CategoryId | 'other'; revenue: number }

/** Voided bills stay in history/exports but never count as sales. */
export const inRange = (bills: Bill[], from: string, to: string): Bill[] => bills.filter((b) => !b.voided && b.day >= from && b.day <= to);

export function salesByDay(bills: Bill[], from: string, to: string): DaySales[] {
  const map = new Map<string, DaySales>();
  for (const b of inRange(bills, from, to)) {
    const d = map.get(b.day) ?? { day: b.day, total: 0, bills: 0 };
    d.total += b.total; d.bills++; map.set(b.day, d);
  }
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function byMode(bills: Bill[], from: string, to: string): ModeSplit[] {
  const modes: PayMode[] = ['cash', 'upi', 'udhar'];
  return modes.map((mode) => {
    const rows = inRange(bills, from, to).filter((b) => b.mode === mode);
    return { mode, bills: rows.length, amount: rows.reduce((s, b) => s + b.total, 0) };
  });
}

export function topProducts(bills: Bill[], from: string, to: string, n = 10): ProductSale[] {
  const map = new Map<string, ProductSale>();
  for (const b of inRange(bills, from, to)) for (const l of b.lines) {
    const a = map.get(l.pid) ?? { pid: l.pid, name: l.name, emoji: l.emoji, unit: l.unit, qty: 0, revenue: 0 };
    a.qty += l.qty; a.revenue += lineTotal(l); map.set(l.pid, a);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, n);
}

export function byCategory(bills: Bill[], from: string, to: string, products: Product[]): CategorySale[] {
  const catOf = new Map(products.map((p) => [p.id, p.category]));
  const map = new Map<string, number>();
  for (const b of inRange(bills, from, to)) for (const l of b.lines) {
    const c = l.category ?? catOf.get(l.pid) ?? 'other';
    map.set(c, (map.get(c) ?? 0) + lineTotal(l));
  }
  return [...map.entries()].map(([category, revenue]) => ({ category: category as CategorySale['category'], revenue })).sort((a, b) => b.revenue - a.revenue);
}

export interface ReportSummary {
  sales: number; billCount: number; avgBill: number; taxCollected: number; itemCount: number;
  modes: ModeSplit[]; days: DaySales[]; top: ProductSale[]; categories: CategorySale[];
}

export function summarise(bills: Bill[], from: string, to: string, products: Product[]): ReportSummary {
  const rows = inRange(bills, from, to);
  const sales = rows.reduce((s, b) => s + b.total, 0);
  return {
    sales, billCount: rows.length, avgBill: rows.length ? Math.round(sales / rows.length) : 0,
    taxCollected: rows.reduce((s, b) => s + (b.taxTotal ?? 0), 0),
    itemCount: rows.reduce((s, b) => s + b.lines.length, 0),
    modes: byMode(bills, from, to), days: salesByDay(bills, from, to),
    top: topProducts(bills, from, to), categories: byCategory(bills, from, to, products),
  };
}

export const totalOutstanding = (udhar: Udhar[]): number => udhar.reduce((s, u) => s + udharOutstanding(u), 0);
