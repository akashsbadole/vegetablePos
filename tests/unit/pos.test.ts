import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, amountToQty, billTax, billText, lineTax, lineTotal, money, qtyText, roundTotal, sumLines,
  type Bill, type Line, type Product,
} from '@/lib/pos';
import { CATALOG } from '@/lib/catalog';
import { parseVoice } from '@/lib/voice';

const line = (over: Partial<Line>): Line => ({ pid: 'onion', name: 'Onion', emoji: '🧅', unit: 'kg', rate: 3000, qty: 1000, ...over });

describe('money & rounding (integer paise)', () => {
  it('lineTotal rounds per line to nearest paise', () => {
    expect(lineTotal({ rate: 3000, qty: 333 })).toBe(999);
    expect(lineTotal({ rate: 3000, qty: 500 })).toBe(1500);
    expect(lineTotal({ rate: 5 * 100, qty: 1000 })).toBe(500);
    expect(sumLines([line({ qty: 333 }), line({ pid: 'x', rate: 4000, qty: 250 })])).toBe(999 + 1000);
  });
  it('roundTotal modes', () => {
    expect(roundTotal(750, 'none')).toBe(750);
    expect(roundTotal(750, 'rupee')).toBe(800);
    expect(roundTotal(749, 'rupee')).toBe(700);
    expect(roundTotal(760, 'half')).toBe(750);
    expect(roundTotal(780, 'half')).toBe(800);
  });
  it('amount mode qty may be off by a paisa — displayed total is always lineTotal(qty)', () => {
    const qty = amountToQty(1000, 3000);
    expect(qty).toBe(333);
    expect(lineTotal({ rate: 3000, qty })).toBe(999);
    expect(amountToQty(0, 3000)).toBe(0);
    expect(amountToQty(1000, 0)).toBe(0);
  });
  it('formats money and qty', () => {
    expect(money(1500)).toBe('₹15');
    expect(money(999)).toBe('₹9.99');
    expect(qtyText({ unit: 'kg', qty: 333 })).toBe('333 g');
    expect(qtyText({ unit: 'kg', qty: 1500 })).toBe('1.5 kg');
    expect(qtyText({ unit: 'bunch', qty: 500 })).toBe('0.5 bunch');
  });
});

describe('GST-ready tax split (default exempt)', () => {
  it('exempt lines have zero tax', () => {
    expect(lineTax(line({ gstRate: 0 }))).toBe(0);
    expect(billTax([line({})])).toEqual({ taxable: 3000, taxTotal: 0, cgst: 0, sgst: 0, igst: 0 });
  });
  it('inclusive 5% split reconciles exactly', () => {
    const l = line({ rate: 10500, gstRate: 5 });
    const t = billTax([l]);
    expect(t).toEqual({ taxable: 10000, taxTotal: 500, cgst: 250, sgst: 250, igst: 0 });
    expect(t.cgst + t.sgst).toBe(t.taxTotal);
  });
  it('odd paise tax still reconciles cgst+sgst', () => {
    const t = billTax([line({ rate: 9999, gstRate: 18 })]);
    expect(t.cgst + t.sgst).toBe(t.taxTotal);
    expect(t.taxable + t.taxTotal).toBe(9999);
  });
  it('inter-state uses IGST', () => {
    const t = billTax([line({ rate: 10500, gstRate: 5 })], true);
    expect(t.igst).toBe(500);
    expect(t.cgst + t.sgst).toBe(0);
  });
  it('billText carries total, change and bill-of-supply note only with GSTIN', () => {
    const bill: Bill = {
      id: 'b1', token: 101, day: '2026-12-15', createdAt: Date.now(), mode: 'cash', lines: [line({})],
      subtotal: 3000, roundOff: 0, total: 3000, tendered: 5000, customerName: null, customerPhone: null, synced: 0,
    };
    expect(billText(bill, DEFAULT_SETTINGS)).toContain('TOTAL: ₹30');
    expect(billText(bill, DEFAULT_SETTINGS)).toContain('Change: ₹20');
    expect(billText(bill, { ...DEFAULT_SETTINGS, gstin: '22AAAAA0000A1Z5' })).toContain('Bill of Supply');
    expect(billText(bill, DEFAULT_SETTINGS)).not.toContain('Bill of Supply');
  });
});

describe('catalog', () => {
  it('has 150+ unique SKUs including pack variants', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(150);
    expect(new Set(CATALOG.map((c) => c.name)).size).toBe(CATALOG.length);
    const pack = CATALOG.find((c) => c.name === 'Onion 500g');
    expect(pack).toMatchObject({ unit: 'pc', rate: 1500, packQty: 500 });
  });
});

const products: Product[] = CATALOG.slice(0, 40).map((c, i) => ({
  id: c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  sku: c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase(),
  name: c.name, emoji: c.emoji, category: c.category, unit: c.unit, rate: c.rate,
  sort: i, updatedAt: 0, dirty: 0, variantLabel: c.variantLabel, aliases: c.aliases, gstRate: c.gstRate,
}));

describe('voice parsing', () => {
  it('parses kg and gram quantities', () => {
    expect(parseVoice(['2 kilo onion'], products)).toEqual([{ type: 'add', pid: 'onion', qty: 2000 }]);
    expect(parseVoice(['500 gram tomato'], products)).toEqual([{ type: 'add', pid: 'tomato', qty: 500 }]);
  });
  it('parses rupee-amount intent through amountToQty', () => {
    const r = parseVoice(['50 rupees onion'], products);
    expect(r).toEqual([{ type: 'add', pid: 'onion', qty: amountToQty(5000, 3000) }]);
  });
  it('parses hindi weight + alias', () => {
    const r = parseVoice(['2 किलो प्याज'], products);
    expect(r[0]).toMatchObject({ type: 'add', pid: 'onion', qty: 2000 });
  });
  it('parses remove / clear intents', () => {
    expect(parseVoice(['remove onion'], products)).toEqual([{ type: 'remove', pid: 'onion' }]);
    expect(parseVoice(['clear cart'], products)).toEqual([{ type: 'clear' }]);
  });
});
