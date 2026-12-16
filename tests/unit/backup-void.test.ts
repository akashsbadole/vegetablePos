import { describe, expect, it } from 'vitest';
import { billText, parseBackup, udharOutstanding, type Bill, type Settings, type Udhar } from '@/lib/pos';
import { inRange, summarise } from '@/lib/report';

const settings: Settings = {
  shopName: 'Test Shop', upiId: '', rounding: 'none', voiceLang: 'en-IN', speak: false,
  gstin: '', shopState: '', autoPrint: false, interState: false, paperSize: '80mm',
};

const bill = (patch: Partial<Bill>): Bill => ({
  id: 'b1', token: 101, day: '2026-12-16', createdAt: 0, mode: 'cash',
  lines: [{ pid: 'onion', name: 'Onion', emoji: '🧅', unit: 'kg', rate: 3000, qty: 1000 }],
  subtotal: 3000, roundOff: 0, total: 3000, tendered: 3000, customerName: null, customerPhone: null, synced: 0,
  ...patch,
});

describe('voided bills', () => {
  it('are excluded from report ranges and summaries', () => {
    const bills = [bill({ id: 'ok' }), bill({ id: 'void', voided: 1 })];
    expect(inRange(bills, '2026-12-16', '2026-12-16').map((b) => b.id)).toEqual(['ok']);
    const s = summarise(bills, '2026-12-16', '2026-12-16', []);
    expect(s.sales).toBe(3000);
    expect(s.billCount).toBe(1);
  });

  it('bill text marks VOID bills', () => {
    expect(billText(bill({ voided: 1 }), settings)).toContain('VOID');
    expect(billText(bill({}), settings)).not.toContain('VOID');
  });

  it('voided udhar has zero outstanding', () => {
    const u = { id: 'u1', billId: 'b1', name: 'A', phone: '', amount: 5000, paidAmount: 1000, createdAt: 0, settled: 0 as const, settledAt: null, updatedAt: 0, synced: 0 as const } satisfies Udhar;
    expect(udharOutstanding(u)).toBe(4000);
    expect(udharOutstanding({ ...u, voided: 1 })).toBe(0);
  });
});

describe('parseBackup', () => {
  const good = {
    app: 'veg-pos-backup', version: 1, exportedAt: 123,
    settings, products: [], bills: [bill({})], udhar: [], udharPayments: [],
  };

  it('accepts a valid backup object or JSON string', () => {
    expect(parseBackup(good).bills).toHaveLength(1);
    expect(parseBackup(JSON.stringify(good)).app).toBe('veg-pos-backup');
  });

  it('rejects wrong app, version, and missing lists', () => {
    expect(() => parseBackup({ ...good, app: 'other' })).toThrow(/not a Veg POS backup/);
    expect(() => parseBackup({ ...good, version: 2 })).toThrow(/version/);
    expect(() => parseBackup({ ...good, bills: undefined })).toThrow(/bills/);
    expect(() => parseBackup({ ...good, settings: null })).toThrow(/settings/);
    expect(() => parseBackup('{bad json')).toThrow();
  });
});
