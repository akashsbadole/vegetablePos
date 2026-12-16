import type { Bill, Settings } from './pos';

// Pure receipt helpers live here (not imported from pos.ts) so server routes can build
// ESC/POS bytes without pulling Dexie/IndexedDB code into Node.
const lineTotal = (l: { rate: number; qty: number }): number => Math.round((l.rate * l.qty) / 1000);
const money = (p: number): string =>
  '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const qtyText = (l: { unit: 'kg' | 'bunch' | 'pc'; qty: number }): string =>
  l.unit === 'kg' ? (l.qty < 1000 ? `${l.qty} g` : `${+(l.qty / 1000).toFixed(3)} kg`) : `${+(l.qty / 1000).toFixed(2)} ${l.unit}`;
const billChange = (b: Pick<Bill, 'mode' | 'total' | 'tendered' | 'payments'>): number => {
  if (b.mode === 'split') {
    return (b.payments ?? []).reduce((s, p) => s + (p.mode === 'cash' ? Math.max(0, (p.tendered ?? p.amount) - p.amount) : 0), 0);
  }
  if (b.mode === 'cash' && b.tendered !== null && b.tendered !== undefined) return Math.max(0, b.tendered - b.total);
  return 0;
};

/**
 * Pure ESC/POS receipt builder. No Node APIs so it can be unit-tested and reused in the browser.
 * Text is reduced to printable ASCII (thermal printers usually lack ₹ / emoji / Devanagari fonts).
 */
export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;

export function asciiSafe(input: string): string {
  return input
    .replace(/₹/g, 'Rs.')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function receiptWidth(paper: Settings['paperSize'] | undefined): number {
  return paper === '58mm' ? 32 : paper === 'A4' ? 48 : 42;
}

const row = (left: string, right: string, width: number): string => {
  const l = asciiSafe(left), r = asciiSafe(right);
  const room = Math.max(0, width - r.length - 1);
  const clipped = l.length > room ? `${l.slice(0, Math.max(0, room - 1))}…`.replace('…', '.') : l;
  return `${clipped}${' '.repeat(Math.max(1, width - clipped.length - r.length))}${r}`;
};

const wrap = (text: string, width: number): string[] => {
  const words = asciiSafe(text).split(' ').filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= width) cur += ` ${w}`;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
};

const center = (text: string, width: number): string => {
  const t = asciiSafe(text).slice(0, width);
  const pad = Math.max(0, Math.floor((width - t.length) / 2));
  return `${' '.repeat(pad)}${t}`;
};

export interface ReceiptOptions { width?: number }

/** Plain-text receipt (32/42/48 columns) shared by ESC/POS output and tests. */
export function buildReceiptLines(b: Bill, settings: Settings, opts: ReceiptOptions = {}): string[] {
  const w = opts.width ?? receiptWidth(settings.paperSize);
  const rule = '-'.repeat(w);
  const gstin = b.gstin ?? settings.gstin;
  const out: string[] = [center(b.shopName ?? settings.shopName, w)];
  if (gstin) out.push(center(`GSTIN: ${gstin}`, w));
  if (b.voided === 1) out.push(center('*** VOID BILL ***', w));
  out.push(center(`Order #${b.token}`, w));
  out.push(center(new Date(b.createdAt).toLocaleString('en-IN'), w));
  if (b.counterName) out.push(center(`Counter: ${b.counterName}`, w));
  out.push(rule);
  for (const l of b.lines) {
    const name = `${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ''}`;
    out.push(...wrap(name, w));
    out.push(row(`  ${qtyText(l)} x ${money(l.rate)}/${l.unit}`, money(lineTotal(l)), w));
  }
  out.push(rule);
  out.push(row('Subtotal', money(b.subtotal), w));
  if ((b.discount ?? 0) > 0) {
    out.push(row(`Discount${b.discountKind === 'percent' && b.discountValue ? ` (${b.discountValue}%)` : ''}`, `-${money(b.discount ?? 0)}`, w));
  }
  if (b.roundOff) out.push(row('Round-off', `${b.roundOff > 0 ? '+' : '-'}${money(Math.abs(b.roundOff))}`, w));
  if ((b.taxTotal ?? 0) > 0) {
    out.push(row('Taxable', money(b.subtotal - (b.discount ?? 0) - (b.taxTotal ?? 0)), w));
    if (b.igst) out.push(row('IGST', money(b.igst), w));
    else { out.push(row('CGST', money(b.cgst ?? 0), w)); out.push(row('SGST', money(b.sgst ?? 0), w)); }
  } else if (gstin) {
    out.push(center('Bill of Supply - GST exempt', w));
  }
  out.push(row('TOTAL', money(b.total), w));
  out.push(`Mode: ${b.mode.toUpperCase()}`);
  if (b.counterName) out.push(...wrap(`Counter: ${b.counterName}`, w));
  if (b.payments?.length && (b.mode === 'split' || b.payments.some((p) => p.ref))) {
    for (const p of b.payments) out.push(row(`  ${p.mode.toUpperCase()}${p.ref ? ` (${p.ref})` : ''}`, money(p.amount), w));
  }
  if (b.mode === 'cash' && b.tendered !== null && b.tendered !== undefined) {
    out.push(row('Tendered', money(b.tendered), w));
    out.push(row('Change', money(billChange(b)), w));
  } else if (b.mode === 'split') {
    const cash = (b.payments ?? []).filter((p) => p.mode === 'cash');
    const given = cash.reduce((s, p) => s + (p.tendered ?? p.amount), 0);
    if (given > cash.reduce((s, p) => s + p.amount, 0)) out.push(row('Change', money(billChange(b)), w));
  }
  if (b.customerName) out.push(...wrap(`Customer: ${b.customerName}${b.customerPhone ? ` (${b.customerPhone})` : ''}`, w));
  if (b.cashier) out.push(...wrap(`Cashier: ${b.cashier}`, w));
  out.push(rule);
  out.push(center('Thank you! Visit again', w));
  return out;
}

export const DRAWER_KICK = new Uint8Array([ESC, 0x70, 0x00, 0x19, 0xfa]);

const bytes = (parts: Array<string | number[]>): Uint8Array => {
  const enc = new TextEncoder();
  const chunks = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : Uint8Array.from(p)));
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
};

/**
 * Full ESC/POS byte stream: init, centred bold shop header, large token, wrapped items,
 * totals, feed + partial cut, and optional cash-drawer kick (ESC p 0 25 250).
 */
export function buildEscPos(b: Bill, settings: Settings, opts: { openDrawer?: boolean } = {}): Uint8Array {
  const w = receiptWidth(settings.paperSize);
  const lines = buildReceiptLines(b, settings, { width: w });
  const parts: Array<string | number[]> = [
    [ESC, 0x40],                   // ESC @ init
    [ESC, 0x61, 0x01],             // centre align
    [ESC, 0x45, 0x01],             // bold on
    [GS, 0x21, 0x11],              // double width + height
    `${lines[0]}\n`,
    [GS, 0x21, 0x00],              // normal size
    [ESC, 0x45, 0x00],             // bold off
  ];
  // Second line can be GSTIN, VOID or the order line depending on what was rendered.
  let tokenIdx = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i].includes(`Order #${b.token}`)) { tokenIdx = i; break; }
  for (let i = 1; i < lines.length; i++) {
    if (i === tokenIdx) {
      parts.push([GS, 0x21, 0x11], `${lines[i]}\n`, [GS, 0x21, 0x00]);
    } else parts.push(`${lines[i]}\n`);
  }
  parts.push([ESC, 0x64, 0x03]);    // feed 3 lines
  parts.push([GS, 0x56, 0x42, 0x00]); // partial cut (GS V 66 0)
  if (opts.openDrawer) parts.push([ESC, 0x70, 0x00, 0x19, 0xfa]); // drawer kick pin 2
  return bytes(parts);
}
