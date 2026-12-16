import { type Bill, type CategoryId, type PayMode, type Product, type Udhar, lineTotal, money, udharOutstanding } from './pos';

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
  const acc: Record<string, { amount: number; bills: Set<string> }> = {
    cash: { amount: 0, bills: new Set() }, upi: { amount: 0, bills: new Set() }, udhar: { amount: 0, bills: new Set() },
  };
  for (const b of inRange(bills, from, to)) {
    if (b.mode === 'split' && b.payments?.length) {
      // Split bills contribute each payment part to its own mode bucket; bills count unique bills per mode.
      for (const p of b.payments) {
        if (p.mode in acc && p.amount > 0) { acc[p.mode].amount += p.amount; acc[p.mode].bills.add(b.id); }
      }
    } else if (b.mode in acc) {
      acc[b.mode].amount += b.total; acc[b.mode].bills.add(b.id);
    } else {
      // Legacy split bill with no payment parts: keep the total visible under udhar? No — count under cash fallback would mislead.
      // Attribute to the first mode only if payments are missing is impossible; keep sales totals reconciled by adding to cash? Better skip from mode split only if unknown.
    }
  }
  return modes.map((mode) => ({ mode, bills: acc[mode].bills.size, amount: acc[mode].amount }));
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
  discountTotal: number; modes: ModeSplit[]; days: DaySales[]; top: ProductSale[]; categories: CategorySale[];
}

export function summarise(bills: Bill[], from: string, to: string, products: Product[]): ReportSummary {
  const rows = inRange(bills, from, to);
  const sales = rows.reduce((s, b) => s + b.total, 0);
  return {
    sales, billCount: rows.length, avgBill: rows.length ? Math.round(sales / rows.length) : 0,
    taxCollected: rows.reduce((s, b) => s + (b.taxTotal ?? 0), 0),
    discountTotal: rows.reduce((s, b) => s + (b.discount ?? 0), 0),
    itemCount: rows.reduce((s, b) => s + b.lines.length, 0),
    modes: byMode(bills, from, to), days: salesByDay(bills, from, to),
    top: topProducts(bills, from, to), categories: byCategory(bills, from, to, products),
  };
}

export const totalOutstanding = (udhar: Udhar[]): number => udhar.reduce((s, u) => s + udharOutstanding(u), 0);

/** Builds a plain-text end-of-day report suitable for email / WhatsApp sharing. */
export function reportText(settings: { shopName: string; gstin: string }, from: string, to: string, summary: ReportSummary, owed: number): string {
  const { sales, billCount, avgBill, taxCollected, itemCount, modes, days, top, categories } = summary;
  const lines: string[] = [];
  lines.push(settings.shopName);
  if (settings.gstin) lines.push(`GSTIN: ${settings.gstin}`);
  lines.push(`End-of-Day Report · ${from} → ${to}`);
  lines.push('---');
  lines.push(`Total sales: ${money(sales)}  (${billCount} bills · ${itemCount} items)`);
  if (summary.discountTotal) lines.push(`Discounts given: ${money(summary.discountTotal)}`);
  lines.push(`Average bill: ${money(avgBill)}`);
  lines.push(`Tax collected: ${money(taxCollected)}`);
  lines.push('');
  lines.push('Sales by day:');
  for (const d of days) lines.push(`  ${d.day}: ${money(d.total)} (${d.bills} bill${d.bills === 1 ? '' : 's'})`);
  lines.push('');
  lines.push('Payment modes:');
  for (const m of modes) lines.push(`  ${m.mode.charAt(0).toUpperCase() + m.mode.slice(1)}: ${money(m.amount)} (${m.bills} bill${m.bills === 1 ? '' : 's'})`);
  lines.push('');
  lines.push('Top products:');
  for (const t of top) lines.push(`  ${t.name}: ${money(t.revenue)}`);
  lines.push('');
  lines.push('Categories:');
  for (const c of categories) lines.push(`  ${c.category}: ${money(c.revenue)}`);
  lines.push('');
  lines.push(`Udhar outstanding: ${money(owed)}`);
  lines.push('');
  lines.push(`-- ${settings.shopName} (Veg POS)`);
  return lines.join('\n');
}
