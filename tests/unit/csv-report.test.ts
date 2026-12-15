import { describe, expect, it } from 'vitest';
import { parseCsv, planProductImport } from '@/lib/csv';
import { byCategory, inRange, summarise, topProducts } from '@/lib/report';
import type { Bill, Product } from '@/lib/pos';

const prod = (over: Partial<Product>): Product => ({
  id: 'onion', sku: 'ONION', name: 'Onion', emoji: '🧅', category: 'staples', unit: 'kg', rate: 3000,
  sort: 0, updatedAt: 0, dirty: 0, active: 1, stockQty: null, ...over,
});

describe('parseCsv', () => {
  it('handles BOM, CRLF, quoted commas/newlines and escaped quotes', () => {
    const text = '\uFEFFname,sku,description\r\n"Onion, red",ONION,"say ""hi""\nthere"\r\n';
    const p = parseCsv(text);
    expect(p.headers).toEqual(['name', 'sku', 'description']);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0].cells[0]).toBe('Onion, red');
    expect(p.rows[0].cells[2]).toBe('say "hi"\nthere');
  });
  it('throws on unclosed quote and empty file', () => {
    expect(() => parseCsv('a,b\n"oops,2')).toThrow(/Unclosed quote/);
    expect(() => parseCsv('')).toThrow(/empty/);
  });
});

describe('planProductImport', () => {
  const csv = (rows: string): string => `name,sku,category,unit,price,stock\n${rows}`;

  it('creates new and updates existing SKUs; converts stock to milli-units', () => {
    const plan = planProductImport(parseCsv(csv('Onion,ONION,Daily Staples,kg,32,10\nNew Veg,NEW-1,Leafy Greens,bunch,15,5')), [prod({})]);
    expect(plan.fileErrors).toEqual([]);
    expect(plan.plans.map((r) => r.action)).toEqual(['update', 'create']);
    expect(plan.plans[0].data).toMatchObject({ rate: 3200, stockQty: 10000 });
    expect(plan.plans[1].data).toMatchObject({ sku: 'NEW-1', unit: 'bunch', stockQty: 5000 });
  });

  it('row errors: bad category/unit/price, duplicate sku in file, bad stock', () => {
    const plan = planProductImport(parseCsv(csv([
      'Bad Cat,BAD-1,Space Food,kg,10,',
      'Bad Unit,BAD-2,Roots,crate,10,',
      'Bad Price,BAD-3,Roots,kg,-5,',
      'Dup,DUP-1,Roots,kg,10,',
      'Dup2,DUP-1,Roots,kg,10,',
      'Bad Stock,BAD-4,Roots,kg,10,-3',
    ].join('\n'))), []);
    expect(plan.plans[3].action).toBe('create'); // first DUP-1 is valid; second is the duplicate error
    expect(plan.plans.filter((r) => r.action === 'error')).toHaveLength(5);
    expect(plan.plans[0].errors.join(' ')).toMatch(/category/);
    expect(plan.plans[1].errors.join(' ')).toMatch(/unit/);
    expect(plan.plans[2].errors.join(' ')).toMatch(/price/);
    expect(plan.plans[4].errors.join(' ')).toMatch(/duplicate/);
    expect(plan.plans[5].errors.join(' ')).toMatch(/stock/);
  });

  it('missing required header is a file error; unknown columns warn', () => {
    const plan = planProductImport(parseCsv('name,sku,color\nX,X1,red'), []);
    expect(plan.fileErrors.join(' ')).toMatch(/Missing required/);
    const plan2 = planProductImport(parseCsv('name,sku,category,unit,price,color\nX,X1,Roots,kg,10,red'), []);
    expect(plan2.warnings.join(' ')).toMatch(/color/);
    expect(plan2.plans[0].action).toBe('create');
  });
});

const bill = (over: Partial<Bill>): Bill => ({
  id: 'b1', token: 101, day: '2026-12-15', createdAt: Date.now(), mode: 'cash',
  lines: [{ pid: 'onion', name: 'Onion', emoji: '🧅', unit: 'kg', rate: 3000, qty: 1000, category: 'staples' }],
  subtotal: 3000, roundOff: 0, total: 3000, tendered: null, customerName: null, customerPhone: null, synced: 0, ...over,
});

describe('report aggregates', () => {
  const bills = [
    bill({}),
    bill({ id: 'b2', token: 102, day: '2026-12-16', mode: 'upi', total: 1500, subtotal: 1500, lines: [{ pid: 'spinach', name: 'Spinach', emoji: '🍃', unit: 'bunch', rate: 2000, qty: 1000 }] }),
  ];
  it('date range is inclusive and summaries match', () => {
    expect(inRange(bills, '2026-12-15', '2026-12-15')).toHaveLength(1);
    const s = summarise(bills, '2026-12-15', '2026-12-16', [prod({})]);
    expect(s).toMatchObject({ sales: 4500, billCount: 2, avgBill: 2250, itemCount: 2 });
    expect(s.modes.find((m) => m.mode === 'upi')?.amount).toBe(1500);
    expect(s.days).toHaveLength(2);
  });
  it('top products and category fallback to product lookup', () => {
    expect(topProducts(bills, '2026-12-15', '2026-12-16')[0].name).toBe('Onion');
    const cats = byCategory(bills, '2026-12-15', '2026-12-16', [prod({ category: 'roots' })]);
    // line 1 snapshots staples; line 2 has no category and pid not in products -> other
    expect(cats).toEqual([{ category: 'staples', revenue: 3000 }, { category: 'other', revenue: 2000 }]);
  });
});
