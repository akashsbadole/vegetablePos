import { describe, expect, it } from 'vitest';
import { PRODUCT_TEMPLATE_CSV, importCreateProduct, parseCsv, planProductImport } from '@/lib/csv';
import { parseBackup, type Category, type Product } from '@/lib/pos';

const prod = (over: Partial<Product> = {}): Product => ({
  id: 'onion', sku: 'ONION', name: 'Onion', emoji: '🧅', category: 'staples', unit: 'kg', rate: 3000,
  sort: 0, updatedAt: 0, dirty: 0, active: 1, stockQty: null, ...over,
});
const csv = (rows: string[] | string, header = 'name,sku,category,unit,price,stock,barcode'): string =>
  `${header}\n${(Array.isArray(rows) ? rows : [rows]).join('\n')}`;

describe('CSV barcode and custom-category import', () => {
  it('imports valid barcodes on create and update', () => {
    const plan = planProductImport(parseCsv(csv([
      'New Veg,NEW-1,Leafy Greens,bunch,15,5,8900000000001',
      'Onion,ONION,Daily Staples,kg,32,,8900000000002',
    ])), [prod({ barcode: '8900000000002' })]);
    expect(plan.fileErrors).toEqual([]);
    expect(plan.plans.map((r) => r.action)).toEqual(['create', 'update']);
    expect(plan.plans[0].data).toMatchObject({ barcode: '8900000000001', stockQty: 5000 });
    expect(plan.plans[1].data).toMatchObject({ barcode: '8900000000002', rate: 3200 });

    const created = importCreateProduct(plan.plans[0].data!, [prod({})], 5, 123);
    expect(created).toMatchObject({ sku: 'NEW-1', barcode: '8900000000001', sort: 5, updatedAt: 123, dirty: 1 });
  });

  it('rejects malformed and duplicate barcodes', () => {
    const plan = planProductImport(parseCsv(csv([
      'Bad Chars,BAD-1,Roots,kg,10,,AB*CD',
      'Too Long,BAD-2,Roots,kg,10,,' + '1'.repeat(65),
      'Dup A,DUP-A,Roots,kg,10,,8901111111111',
      'Dup B,DUP-B,Roots,kg,10,,8901111111111',
      'Taken,TAKEN-1,Roots,kg,10,,8902222222222',
    ])), [prod({ sku: 'ONION', name: 'Onion', barcode: '8902222222222' })]);
    expect(plan.plans[0]).toMatchObject({ action: 'error', errors: expect.arrayContaining([expect.stringMatching(/barcode may only/)]) });
    expect(plan.plans[1]).toMatchObject({ action: 'error', errors: expect.arrayContaining([expect.stringMatching(/longer than 64/)]) });
    expect(plan.plans[2].action).toBe('create');
    expect(plan.plans[3]).toMatchObject({ action: 'error', errors: expect.arrayContaining([expect.stringMatching(/duplicate barcode/)]) });
    expect(plan.plans[4]).toMatchObject({ action: 'error', errors: expect.arrayContaining([expect.stringMatching(/already used by Onion/)]) });
  });

  it('allows an existing product to keep its own barcode on update', () => {
    const plan = planProductImport(parseCsv(csv('Onion,ONION,Daily Staples,kg,31,,8902222222222')), [prod({ barcode: '8902222222222' })]);
    expect(plan.plans[0].action).toBe('update');
    expect(plan.plans[0].errors).toEqual([]);
  });

  it('accepts user-created categories when provided, rejects unknown ones', () => {
    const cats: Category[] = [{ id: 'mushrooms', name: 'Mushrooms', dot: '#000' }];
    const ok = planProductImport(parseCsv(csv('Button Mushroom,MUSH-1,Mushrooms,kg,120,,')), [], cats);
    expect(ok.plans[0]).toMatchObject({ action: 'create', data: { category: 'mushrooms' } });

    const idOk = planProductImport(parseCsv(csv('Button Mushroom,MUSH-1,mushrooms,kg,120,,')), [], cats);
    expect(idOk.plans[0].action).toBe('create');

    const bad = planProductImport(parseCsv(csv('Space Food,SPACE-1,Space Food,kg,120,,')), [], cats);
    expect(bad.plans[0]).toMatchObject({ action: 'error', errors: expect.arrayContaining([expect.stringMatching(/not one of/)]) });
  });

  it('template includes the barcode column', () => {
    expect(PRODUCT_TEMPLATE_CSV.split('\n')[0]).toContain('barcode');
    const p = parseCsv(PRODUCT_TEMPLATE_CSV);
    expect(p.headers).toContain('barcode');
  });
});

describe('backup compatibility for new tables', () => {
  const base = {
    app: 'veg-pos-backup', version: 1, exportedAt: 0,
    settings: {}, products: [], bills: [], udhar: [], udharPayments: [],
  };

  it('defaults missing new-table arrays to empty (legacy backups)', () => {
    const parsed = parseBackup(base);
    expect(parsed.returns).toEqual([]);
    expect(parsed.shifts).toEqual([]);
    expect(parsed.stockAdjustments).toEqual([]);
    expect(parsed.audit).toEqual([]);
    expect(parsed.paymentIntents).toEqual([]);
    expect(parsed.settings.shopName).toBeTruthy();
  });

  it('keeps new-table arrays and rejects non-array values', () => {
    const parsed = parseBackup({ ...base, returns: [{ id: 'r1' }], shifts: [{ id: 's1' }], stockAdjustments: [{ id: 'a1' }], audit: [{ id: 'au1' }], paymentIntents: [{ id: 'p1' }] });
    expect(parsed.returns).toHaveLength(1);
    expect(parsed.shifts).toHaveLength(1);
    expect(parsed.stockAdjustments).toHaveLength(1);
    expect(parsed.audit).toHaveLength(1);
    expect(parsed.paymentIntents).toHaveLength(1);
    expect(() => parseBackup({ ...base, returns: 'nope' })).toThrow(/returns/);
  });
});
