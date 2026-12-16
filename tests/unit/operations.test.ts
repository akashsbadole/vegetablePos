import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, billChange, billTax, computeShiftSummary, discountAmount, discountFromInput, findByCode,
  money, planReturn, planStockAdjustment, qtyText, reminderLinks, udharReminderMessage, upiPayUrl, validatePayments,
  waPhone, type Bill, type Line, type PaymentPart, type Product, type ReturnRecord, type Settings, type UdharPayment,
} from '@/lib/pos';
import { byMode, inRange, reportText, summarise } from '@/lib/report';
import { DRAWER_KICK, ESC, GS, asciiSafe, buildEscPos, buildReceiptLines, receiptWidth } from '@/lib/escpos';
import { ScaleBuffer, parseScaleFrame } from '@/lib/scale';

const line = (over: Partial<Line> = {}): Line => ({
  pid: 'onion', name: 'Onion', emoji: '🧅', unit: 'kg', rate: 3000, qty: 1000, ...over,
});

const bill = (over: Partial<Bill> = {}): Bill => ({
  id: 'b1', token: 101, day: '2026-12-16', createdAt: new Date('2026-12-16T10:00:00').getTime(), mode: 'cash',
  lines: [line()], subtotal: 3000, roundOff: 0, total: 3000, tendered: null, customerName: null, customerPhone: null,
  synced: 0, ...over,
});

const settings: Settings = { ...DEFAULT_SETTINGS, shopName: 'Test Shop' };

describe('discounts and tax', () => {
  it('computes rupee and percent discounts, clamped to subtotal', () => {
    expect(discountAmount(10000, 'percent', 10)).toBe(1000);
    expect(discountAmount(10000, 'percent', 150)).toBe(10000);
    expect(discountAmount(10000, 'rupee', 2500)).toBe(2500);
    expect(discountAmount(10000, 'rupee', 20000)).toBe(10000);
    expect(discountAmount(0, 'percent', 10)).toBe(0);
    expect(discountAmount(10000, 'rupee', -5)).toBe(0);
  });

  it('parses raw cashier input and caps at the bill subtotal', () => {
    expect(discountFromInput(10000, 'percent', '12.5')).toEqual({ discount: 1250, value: 12.5 });
    expect(discountFromInput(10000, 'rupee', '25')).toEqual({ discount: 2500, value: 2500 });
    expect(discountFromInput(10000, 'rupee', '500')).toEqual({ discount: 10000, value: 10000 });
    expect(discountFromInput(10000, 'percent', 'oops')).toEqual({ discount: 0, value: 0 });
  });

  it('splits inclusive GST intra-state and inter-state, and scales tax after discount', () => {
    const taxable = [line({ rate: 3000, qty: 1000, gstRate: 5 })]; // ₹30 inclusive @ 5% => ₹143 tax
    const noDisc = billTax(taxable, false, 0);
    expect(noDisc.taxTotal).toBe(143);
    expect(noDisc.cgst + noDisc.sgst).toBe(noDisc.taxTotal);
    expect(noDisc.cgst).toBe(72);
    expect(noDisc.sgst).toBe(71);
    expect(noDisc.igst).toBe(0);
    expect(noDisc.taxable).toBe(3000 - 143);

    const inter = billTax(taxable, true, 0);
    expect(inter).toMatchObject({ taxTotal: 143, cgst: 0, sgst: 0, igst: 143, taxable: 2857 });

    const discounted = billTax(taxable, false, 300); // net ₹27
    expect(discounted).toMatchObject({ taxTotal: 129, cgst: 65, sgst: 64, taxable: 2700 - 129 });

    const exempt = billTax([line()], false, 0);
    expect(exempt).toEqual({ taxable: 3000, taxTotal: 0, cgst: 0, sgst: 0, igst: 0 });
  });
});

describe('split payments and change', () => {
  const cash = (amount: number, tendered?: number): PaymentPart => ({ mode: 'cash', amount, tendered });
  const upi = (amount: number): PaymentPart => ({ mode: 'upi', amount });

  it('accepts balanced splits and rejects malformed ones', () => {
    expect(validatePayments([cash(1000, 1000), upi(2000)], 3000)).toEqual({ ok: true });
    expect(validatePayments([cash(1000, 5000), upi(2000)], 3000)).toEqual({ ok: true });

    expect(validatePayments([cash(3000)], 3000)).toMatchObject({ ok: false, error: expect.stringMatching(/two payment parts/) });
    expect(validatePayments([cash(1000), upi(1000)], 3000)).toMatchObject({ ok: false, error: expect.stringMatching(/add up to/) });
    expect(validatePayments([cash(0), upi(3000)], 3000)).toMatchObject({ ok: false, error: expect.stringMatching(/positive/) });
    expect(validatePayments([cash(1000.5), upi(1999.5)], 3000)).toMatchObject({ ok: false, error: expect.stringMatching(/positive/) });
    expect(validatePayments([cash(1000, 500), upi(2000)], 3000)).toMatchObject({ ok: false, error: expect.stringMatching(/tendered/) });
    expect(validatePayments([{ mode: 'card' as PaymentPart['mode'], amount: 3000 }, upi(1)], 3001)).toMatchObject({ ok: false, error: expect.stringMatching(/Unknown payment mode/) });
  });

  it('computes cash change for cash and split bills only', () => {
    expect(billChange(bill({ mode: 'cash', total: 3000, tendered: 5000 }))).toBe(2000);
    expect(billChange(bill({ mode: 'cash', total: 3000, tendered: null }))).toBe(0);
    expect(billChange(bill({ mode: 'upi', total: 3000, tendered: 5000 }))).toBe(0);
    expect(billChange(bill({ mode: 'split', total: 3000, payments: [cash(1000, 1500), upi(2000)] }))).toBe(500);
    expect(billChange(bill({ mode: 'split', total: 3000, payments: [cash(1000), upi(2000)] }))).toBe(0);
  });
});

describe('barcode / SKU lookup', () => {
  const products: Product[] = [
    { id: 'onion', sku: 'ONION', name: 'Onion', emoji: '🧅', category: 'staples', unit: 'kg', rate: 3000, sort: 0, updatedAt: 0, dirty: 0, barcode: '8901234567890' },
    { id: 'tomato', sku: 'TOMATO-500G', name: 'Tomato 500g', emoji: '🍅', category: 'staples', unit: 'kg', rate: 2000, sort: 1, updatedAt: 0, dirty: 0, barcode: 'ABC-123' },
  ];

  it('matches barcode or SKU case-insensitively with scanner whitespace trimmed', () => {
    expect(findByCode(products, ' 8901234567890\r\n')?.id).toBe('onion');
    expect(findByCode(products, 'abc-123')?.id).toBe('tomato');
    expect(findByCode(products, 'onion')?.id).toBe('onion');
    expect(findByCode(products, 'missing')).toBeNull();
    expect(findByCode(products, '   ')).toBeNull();
  });

  it('builds a UPI URI with amount and reference', () => {
    const url = upiPayUrl('shop@upi', 'Sabzi Mandi', 3050, 'ORD-101', 'Order #101');
    expect(url.startsWith('upi://pay?')).toBe(true);
    const q = new URL(url).searchParams;
    expect(q.get('pa')).toBe('shop@upi');
    expect(q.get('pn')).toBe('Sabzi Mandi');
    expect(q.get('am')).toBe('30.50');
    expect(q.get('cu')).toBe('INR');
    expect(q.get('tr')).toBe('ORD-101');
    expect(q.get('tn')).toBe('Order #101');
    expect(new URL(upiPayUrl('shop@upi', 'Shop', 100)).searchParams.has('tr')).toBe(false);
  });
});

describe('returns and refunds', () => {
  const billLines = [
    line({ pid: 'onion', name: 'Onion', rate: 3000, qty: 1000 }),
    line({ pid: 'tomato', name: 'Tomato', rate: 2000, qty: 2000 }),
  ];
  const twoItems = bill({ id: 'b2', lines: billLines, subtotal: 7000, total: 7000, roundOff: 0 });

  it('plans partial and full returns with scaled refunds', () => {
    const full = planReturn(twoItems, [{ pid: 'onion', qty: 1000 }]);
    expect(full).toEqual({ ok: true, lines: [{ pid: 'onion', name: 'Onion', unit: 'kg', qty: 1000, refund: 3000 }], refundAmount: 3000 });

    const partial = planReturn(twoItems, [{ pid: 'tomato', qty: 500 }]);
    expect(partial.ok && partial.refundAmount).toBe(1000);

    // Bill with round-off: refund scales by total/subtotal.
    const rounded = { ...twoItems, total: 6900, roundOff: -100 };
    const scaled = planReturn(rounded, [{ pid: 'onion', qty: 1000 }]);
    expect(scaled.ok && scaled.refundAmount).toBe(2957);
  });

  it('subtracts prior returns and rejects over-returns or invalid bills', () => {
    const prior: ReturnRecord[] = [{
      id: 'r1', billId: 'b2', token: 101, day: '2026-12-16', createdAt: 1,
      lines: [{ pid: 'onion', name: 'Onion', unit: 'kg', qty: 500, refund: 1500 }], refundAmount: 1500,
      method: 'cash', reason: 'bruised', restocked: false,
    }];
    expect(planReturn(twoItems, [{ pid: 'onion', qty: 500 }], prior)).toMatchObject({ ok: true, refundAmount: 1500 });
    const tooMany = planReturn(twoItems, [{ pid: 'onion', qty: 501 }], prior);
    expect(tooMany).toMatchObject({ ok: false, error: expect.stringMatching(/Only/) });

    const fullyRefunded = planReturn(twoItems, [{ pid: 'onion', qty: 100 }], [{ ...prior[0], lines: [{ pid: 'onion', name: 'Onion', unit: 'kg', qty: 1000, refund: 3000 }, { pid: 'tomato', name: 'Tomato', unit: 'kg', qty: 2000, refund: 4000 }], refundAmount: 7000 }]);
    expect(fullyRefunded).toMatchObject({ ok: false, error: expect.stringMatching(/can still be returned/) });

    expect(planReturn(twoItems, [])).toMatchObject({ ok: false, error: expect.stringMatching(/Select/) });
    expect(planReturn(twoItems, [{ pid: 'onion', qty: 0 }])).toMatchObject({ ok: false });
    expect(planReturn(twoItems, [{ pid: 'onion', qty: 10.5 }])).toMatchObject({ ok: false, error: expect.stringMatching(/whole unit/) });
    expect(planReturn(twoItems, [{ pid: 'ghost', qty: 100 }])).toMatchObject({ ok: false, error: expect.stringMatching(/not on this bill/) });
    expect(planReturn(twoItems, [{ pid: 'onion', qty: 100 }, { pid: 'onion', qty: 100 }])).toMatchObject({ ok: false, error: expect.stringMatching(/Duplicate/) });
    expect(planReturn({ ...twoItems, voided: 1 }, [{ pid: 'onion', qty: 100 }])).toMatchObject({ ok: false, error: expect.stringMatching(/Voided/) });
  });
});

describe('shift reconciliation', () => {
  it('computes cash/UPI/udhar sales, refunds and expected drawer cash for one day', () => {
    const day = '2026-12-16';
    const ts = new Date(`${day}T12:00:00`).getTime();
    const bills: Bill[] = [
      bill({ id: 'cash', day, mode: 'cash', total: 10000 }),
      bill({ id: 'upi', day, mode: 'upi', total: 5000 }),
      bill({ id: 'udhar', day, mode: 'udhar', total: 3000 }),
      bill({ id: 'split', day, mode: 'split', total: 6000, payments: [{ mode: 'cash', amount: 4000, tendered: 5000 }, { mode: 'upi', amount: 2000 }] }),
      bill({ id: 'void', day, mode: 'cash', total: 9999, voided: 1 }),
      bill({ id: 'other', day: '2026-12-17', mode: 'cash', total: 8888 }),
    ];
    const returns: ReturnRecord[] = [
      { id: 'r1', billId: 'cash', token: 101, day, createdAt: ts, lines: [], refundAmount: 1500, method: 'cash', reason: 'x', restocked: false },
      { id: 'r2', billId: 'upi', token: 102, day, createdAt: ts, lines: [], refundAmount: 500, method: 'upi', reason: 'x', restocked: false },
      { id: 'r3', billId: 'cash', token: 101, day: '2026-12-17', createdAt: ts, lines: [], refundAmount: 999, method: 'cash', reason: 'x', restocked: false },
    ];
    const payments: UdharPayment[] = [
      { id: 'p1', udharId: 'u1', amount: 700, createdAt: ts, mode: 'cash' },
      { id: 'p2', udharId: 'u1', amount: 300, createdAt: ts, mode: 'upi' },
      { id: 'p3', udharId: 'u1', amount: 999, createdAt: new Date('2026-12-17T12:00:00').getTime(), mode: 'cash' },
    ];
    const s = computeShiftSummary(day, bills, returns, payments, 5000);
    expect(s).toMatchObject({
      day, bills: 4, returns: 2, openingFloat: 5000,
      cashSales: 14000, upiSales: 7000, udharSales: 3000, totalSales: 24000,
      refunds: 2000, cashRefunds: 1500, cashUdharPayments: 700, expectedCash: 18200,
    });
  });
});

describe('wastage and stock count planning', () => {
  const tracked: Pick<Product, 'unit' | 'rate' | 'stockQty'> = { unit: 'kg', rate: 3000, stockQty: 2000 };

  it('reduces stock for wastage and values the loss', () => {
    expect(planStockAdjustment(tracked, 'wastage', 250)).toEqual({ ok: true, delta: -250, nextQty: 1750, value: -750 });
    expect(planStockAdjustment(tracked, 'wastage', 0)).toMatchObject({ ok: false, error: expect.stringMatching(/greater than 0/) });
    expect(planStockAdjustment({ ...tracked, stockQty: null }, 'wastage', 250)).toMatchObject({ ok: false, error: expect.stringMatching(/Turn on stock tracking/) });
    expect(planStockAdjustment(tracked, 'wastage', -1)).toMatchObject({ ok: false, error: expect.stringMatching(/zero or more/) });
    expect(planStockAdjustment(tracked, 'wastage', 1.5)).toMatchObject({ ok: false, error: expect.stringMatching(/zero or more/) });
  });

  it('sets stock to the counted quantity and values the delta', () => {
    expect(planStockAdjustment(tracked, 'count', 5000)).toEqual({ ok: true, delta: 3000, nextQty: 5000, value: 9000 });
    expect(planStockAdjustment(tracked, 'count', 1000)).toEqual({ ok: true, delta: -1000, nextQty: 1000, value: -3000 });
    expect(planStockAdjustment({ ...tracked, stockQty: null }, 'count', 0)).toEqual({ ok: true, delta: 0, nextQty: 0, value: 0 });
  });
});

describe('udhar reminders', () => {
  const u = { name: 'Ramesh', amount: 5000, paidAmount: 2000, voided: 0 as const, createdAt: new Date('2026-12-10T10:00:00').getTime() };

  it('builds a reminder message with outstanding amount, date and optional UPI id', () => {
    const msg = udharReminderMessage(u, 'Test Shop', 'shop@upi');
    expect(msg).toContain('Ramesh');
    expect(msg).toContain('Test Shop');
    expect(msg).toContain(money(3000));
    expect(msg).toContain('shop@upi');
    expect(msg).toContain(new Date(u.createdAt).toLocaleDateString('en-IN'));
    expect(udharReminderMessage({ ...u, paidAmount: 5000 }, 'Test Shop')).not.toContain('UPI');
    expect(udharReminderMessage({ ...u, voided: 1 }, 'Test Shop')).toContain(money(0));
  });

  it('normalises phone numbers and builds wa.me / sms links', () => {
    expect(waPhone('98765 43210')).toBe('919876543210');
    expect(waPhone('+91 9876543210')).toBe('919876543210');
    expect(waPhone('919876543210')).toBe('919876543210');
    expect(waPhone('12345')).toBe('12345');

    expect(reminderLinks('', 'hi')).toBeNull();
    const links = reminderLinks('9876543210', 'Pay ₹30');
    expect(links).not.toBeNull();
    expect(links!.whatsapp).toBe(`https://wa.me/919876543210?text=${encodeURIComponent('Pay ₹30')}`);
    expect(links!.sms).toBe(`sms:9876543210?body=${encodeURIComponent('Pay ₹30')}`);
  });
});

describe('reports with discounts, splits and voids', () => {
  const bills: Bill[] = [
    bill({ id: 'a', mode: 'cash', total: 2500, subtotal: 3000, discount: 500 }),
    bill({
      id: 'b', mode: 'split', total: 6000, subtotal: 6000,
      payments: [{ mode: 'cash', amount: 4000 }, { mode: 'upi', amount: 2000 }],
    }),
    bill({ id: 'c', mode: 'cash', total: 9000, voided: 1 }),
  ];

  it('excludes voided bills and totals discounts', () => {
    expect(inRange(bills, '2026-12-16', '2026-12-16').map((b) => b.id)).toEqual(['a', 'b']);
    const s = summarise(bills, '2026-12-16', '2026-12-16', []);
    expect(s.sales).toBe(8500);
    expect(s.billCount).toBe(2);
    expect(s.discountTotal).toBe(500);
    expect(s.itemCount).toBe(2);
  });

  it('attributes each split payment part to its own mode', () => {
    expect(byMode(bills, '2026-12-16', '2026-12-16')).toEqual([
      { mode: 'cash', bills: 2, amount: 6500 },
      { mode: 'upi', bills: 1, amount: 2000 },
      { mode: 'udhar', bills: 0, amount: 0 },
    ]);
  });

  it('produces shareable end-of-day report text', () => {
    const s = summarise(bills, '2026-12-16', '2026-12-16', []);
    const text = reportText({ shopName: 'Test Shop', gstin: '27ABCDE1234F1Z5' }, '2026-12-16', '2026-12-16', s, 3000);
    expect(text).toContain('Test Shop');
    expect(text).toContain('GSTIN: 27ABCDE1234F1Z5');
    expect(text).toContain('Discounts given');
    expect(text).toContain(money(500));
    expect(text).toContain(money(3000));
    expect(text).toContain('Onion');
  });
});

describe('ESC/POS receipts', () => {
  const escSettings: Settings = { ...settings, paperSize: '80mm', gstin: '27ABCDE1234F1Z5' };

  it('sanitises text and picks widths per paper size', () => {
    expect(asciiSafe('₹30 – “hi” 🧅')).toBe('Rs.30 - "hi"');
    expect(receiptWidth('58mm')).toBe(32);
    expect(receiptWidth('80mm')).toBe(42);
    expect(receiptWidth('A4')).toBe(48);
  });

  it('builds receipt lines with discount, tax, split payments, change and customer', () => {
    const splitBill = bill({
      mode: 'split', total: 3000, subtotal: 3150, discount: 150, roundOff: 0,
      taxTotal: 150, cgst: 75, sgst: 75, counterName: 'Counter 1',
      lines: [line({ rate: 3150, gstRate: 5 })],
      payments: [{ mode: 'cash', amount: 1000, tendered: 1500 }, { mode: 'upi', amount: 2000, ref: 'UPI-1' }],
      customerName: 'Ramesh', customerPhone: '9876543210', cashier: 'owner@shop',
    });
    const lines = buildReceiptLines(splitBill, escSettings);
    const text = lines.join('\n');
    expect(text).toContain('Order #101');
    expect(text).toContain('Counter: Counter 1');
    expect(text).toContain('Discount');
    expect(text).toContain('Taxable');
    expect(text).toContain('CGST');
    expect(text).toContain('SGST');
    expect(text).toContain('TOTAL');
    expect(text).toContain('Mode: SPLIT');
    expect(text).toContain('CASH');
    expect(text).toContain('UPI-1');
    expect(text).toContain('Change');
    expect(text).toContain('Customer: Ramesh (9876543210)');
    expect(text).toContain('Cashier: owner@shop');
    expect(lines.every((l) => l.length <= 42)).toBe(true);
  });

  it('marks void bills and prints Bill of Supply when GST-exempt with GSTIN', () => {
    expect(buildReceiptLines(bill({ voided: 1 }), escSettings).join('\n')).toContain('VOID BILL');
    expect(buildReceiptLines(bill({}), escSettings).join('\n')).toContain('Bill of Supply');
    const noGstin = { ...settings, gstin: '' };
    expect(buildReceiptLines(bill({}), noGstin).join('\n')).not.toContain('Bill of Supply');
  });

  it('emits ESC/POS init, token emphasis, feed/cut and optional drawer kick', () => {
    const bytes = buildEscPos(bill({ counterName: 'C1' }), escSettings);
    expect(Array.from(bytes.slice(0, 2))).toEqual([ESC, 0x40]);
    expect(new TextDecoder().decode(bytes)).toContain('Order #101');
    expect(new TextDecoder().decode(bytes)).toContain('TOTAL');
    const tailWithoutDrawer = Array.from(bytes.slice(-4));
    expect(tailWithoutDrawer).toEqual([GS, 0x56, 0x42, 0x00]);

    const withDrawer = buildEscPos(bill({ mode: 'cash' }), escSettings, { openDrawer: true });
    expect(Array.from(withDrawer.slice(-DRAWER_KICK.length))).toEqual(Array.from(DRAWER_KICK));
    // 58mm uses narrower lines; still contains the total.
    const narrow = buildEscPos(bill({}), { ...escSettings, paperSize: '58mm' });
    expect(new TextDecoder().decode(narrow)).toContain('TOTAL');
  });
});

describe('weighing scale parsing', () => {
  it('parses common stable/unstable scale frames', () => {
    expect(parseScaleFrame('ST,GS,+  1.250kg')).toEqual({ grams: 1250, stable: true });
    expect(parseScaleFrame('US,NT,+0.125kg')).toEqual({ grams: 125, stable: false });
    expect(parseScaleFrame('ST,GS,+  500.0 g')).toEqual({ grams: 500, stable: true });
    expect(parseScaleFrame('= 0.750 kg')).toEqual({ grams: 750, stable: true });
    expect(parseScaleFrame('WT: 2.5kg')).toEqual({ grams: 2500, stable: true });
    expect(parseScaleFrame('1.250')).toEqual({ grams: 1250, stable: true });
    expect(parseScaleFrame('1500')).toEqual({ grams: 1500, stable: true });
  });

  it('ignores zeroes, errors, noise and empty frames', () => {
    expect(parseScaleFrame('ST,GS,+0.000kg')).toBeNull();
    expect(parseScaleFrame('ST,GS,-1.250kg')).toBeNull();
    expect(parseScaleFrame('OL,GS,+  9.999kg')).toBeNull();
    expect(parseScaleFrame('ERR 12')).toBeNull();
    expect(parseScaleFrame('hello world')).toBeNull();
    expect(parseScaleFrame('')).toBeNull();
    expect(parseScaleFrame('\0\0')).toBeNull();
  });

  it('accumulates chunked serial reads and handles missing newlines', () => {
    const buf = new ScaleBuffer();
    expect(buf.push('ST,GS,+1.2')).toEqual([]);
    expect(buf.push('50kg\r\nST,GS,+0.750kg\nNO DATA\n')).toEqual([
      { grams: 1250, stable: true },
      { grams: 750, stable: true },
    ]);
    expect(buf.push('US,NT,+0.5kg')).toEqual([{ grams: 500, stable: false }]);
    expect(buf.push('garbage\n')).toEqual([]);
  });
});
