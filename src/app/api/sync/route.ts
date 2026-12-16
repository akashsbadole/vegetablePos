import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import { auth } from '@/auth';
import type {
  AuditEntry, Bill, Line, PaymentIntent, PaymentPart, Product, ReturnRecord, ShiftClose, StockAdjustment, Udhar, UdharPayment,
} from '@/lib/pos';

/** Server-side recomputation (kept local so this route never pulls Dexie/IndexedDB code into Node). */
const srvLineTotal = (l: Line): number => Math.round((l.rate * l.qty) / 1000);
const srvTax = (lines: Line[], discount: number): { taxTotal: number; cgst: number; sgst: number; igst: number; interState: boolean } => {
  const gross = lines.reduce((s, l) => s + srvLineTotal(l), 0);
  const raw = lines.reduce((s, l) => {
    const r = l.gstRate ?? 0;
    return s + (r > 0 ? Math.round((srvLineTotal(l) * r) / (100 + r)) : 0);
  }, 0);
  const net = Math.max(0, gross - Math.min(Math.max(0, discount), gross));
  const taxTotal = gross > 0 && discount > 0 ? Math.round((raw * net) / gross) : raw;
  return { taxTotal, cgst: 0, sgst: 0, igst: 0, interState: false };
};
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pos_products (
  id text PRIMARY KEY, name text NOT NULL, emoji text NOT NULL, category text NOT NULL, unit text NOT NULL,
  rate integer NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_bills (
  id text PRIMARY KEY, token integer NOT NULL, day date NOT NULL, created_at timestamptz NOT NULL, mode text NOT NULL,
  subtotal integer NOT NULL, round_off integer NOT NULL, total integer NOT NULL, tendered integer,
  customer_name text, customer_phone text, lines jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS pos_bills_day_idx ON pos_bills (day);
CREATE TABLE IF NOT EXISTS pos_udhar (
  id text PRIMARY KEY, bill_id text NOT NULL, name text NOT NULL, phone text NOT NULL, amount integer NOT NULL,
  created_at timestamptz NOT NULL, settled boolean NOT NULL DEFAULT false, settled_at timestamptz, updated_at timestamptz NOT NULL
);
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS variant_label text;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS pack_qty integer;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS hsn text;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS gst_rate numeric NOT NULL DEFAULT 0;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS aliases jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS sku text;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS stock_qty bigint;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE pos_products ADD COLUMN IF NOT EXISTS barcode text;
CREATE UNIQUE INDEX IF NOT EXISTS pos_products_sku_idx ON pos_products (sku) WHERE sku IS NOT NULL;
ALTER TABLE pos_udhar ADD COLUMN IF NOT EXISTS paid_amount integer NOT NULL DEFAULT 0;
ALTER TABLE pos_udhar ADD COLUMN IF NOT EXISTS voided boolean NOT NULL DEFAULT false;
ALTER TABLE pos_udhar ADD COLUMN IF NOT EXISTS last_reminded_at timestamptz;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS tax_total integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS cgst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS sgst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS igst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS shop_name text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS gstin text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS cashier text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS voided boolean NOT NULL DEFAULT false;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS voided_at timestamptz;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS inter_state boolean NOT NULL DEFAULT false;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS discount integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS discount_kind text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS discount_value numeric;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS payments jsonb;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'preparing';
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS counter_id text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS counter_name text;
CREATE TABLE IF NOT EXISTS pos_udhar_payments (
  id text PRIMARY KEY, udhar_id text NOT NULL, amount integer NOT NULL, created_at timestamptz NOT NULL,
  note text, mode text
);
CREATE INDEX IF NOT EXISTS pos_udhar_payments_udhar_idx ON pos_udhar_payments (udhar_id);
CREATE TABLE IF NOT EXISTS pos_returns (
  id text PRIMARY KEY, bill_id text NOT NULL, token integer NOT NULL, day date NOT NULL, created_at timestamptz NOT NULL,
  lines jsonb NOT NULL, refund_amount integer NOT NULL, method text NOT NULL, reason text, restocked boolean NOT NULL DEFAULT false,
  cashier text
);
CREATE INDEX IF NOT EXISTS pos_returns_day_idx ON pos_returns (day);
CREATE TABLE IF NOT EXISTS pos_shifts (
  id text PRIMARY KEY, day date NOT NULL, opened_at timestamptz NOT NULL, closed_at timestamptz NOT NULL,
  opening_float integer NOT NULL, counted_cash integer NOT NULL, expected_cash integer NOT NULL, difference integer NOT NULL,
  cash_sales integer NOT NULL, upi_sales integer NOT NULL, udhar_sales integer NOT NULL, cash_refunds integer NOT NULL,
  cash_udhar_payments integer NOT NULL, total_sales integer NOT NULL, refunds integer NOT NULL, notes text, closed_by text
);
CREATE TABLE IF NOT EXISTS pos_stock_adjustments (
  id text PRIMARY KEY, pid text NOT NULL, name text NOT NULL, unit text NOT NULL, kind text NOT NULL,
  qty integer NOT NULL, value integer NOT NULL, reason text, note text, created_at timestamptz NOT NULL, actor text,
  stock_before bigint, stock_after bigint
);
CREATE TABLE IF NOT EXISTS pos_audit (
  id text PRIMARY KEY, ts timestamptz NOT NULL, actor text, action text NOT NULL, entity_id text, detail text
);
CREATE INDEX IF NOT EXISTS pos_audit_ts_idx ON pos_audit (ts);
CREATE TABLE IF NOT EXISTS pos_payment_intents (
  id text PRIMARY KEY, bill_id text, amount integer NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL,
  paid_at timestamptz, provider_ref text
);`;

const g = globalThis as unknown as { vposPool?: Pool; vposReady?: Promise<unknown> };

async function getPool(): Promise<Pool | null> {
  if (!process.env.DATABASE_URL) return null;
  if (!g.vposPool) {
    g.vposPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: process.env.PGSSL_INSECURE !== 'true' } : undefined });
    g.vposReady = g.vposPool.query(SCHEMA);
  }
  await g.vposReady;
  return g.vposPool;
}

interface SyncBody {
  products?: Product[]; bills?: Bill[]; udhar?: Udhar[];
  udharPayments?: UdharPayment[]; returns?: ReturnRecord[]; shifts?: ShiftClose[];
  stockAdjustments?: StockAdjustment[]; audit?: AuditEntry[]; paymentIntents?: PaymentIntent[];
  counterGroup?: string; day?: string;
}

const bad = (msg: string) => NextResponse.json({ error: msg }, { status: 400 });

function validatePayments(payments: unknown, total: number): string | null {
  if (!Array.isArray(payments) || payments.length < 2) return 'Split bill needs at least two payment parts';
  let sum = 0;
  for (const raw of payments) {
    const p = raw as Partial<PaymentPart> | null;
    if (!p || (p.mode !== 'cash' && p.mode !== 'upi' && p.mode !== 'udhar')) return 'Unknown split payment mode';
    if (!isInt(p.amount) || p.amount <= 0) return 'Split payment amount must be a positive integer';
    if (p.mode === 'cash' && p.tendered != null && (!isInt(p.tendered) || p.tendered < p.amount)) return 'Split cash tendered is less than amount';
    sum += p.amount;
  }
  if (sum !== total) return 'Split payments do not add up to the bill total';
  return null;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const text = await req.text();
  if (text.length > 5_000_000) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
  let body: SyncBody;
  try { body = JSON.parse(text) as SyncBody; } catch { return bad('Invalid JSON'); }
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? v as T[] : []);
  const products = arr<Product>(body.products);
  const bills = arr<Bill>(body.bills);
  const udhar = arr<Udhar>(body.udhar);
  const udharPayments = arr<UdharPayment>(body.udharPayments);
  const returns = arr<ReturnRecord>(body.returns);
  const shifts = arr<ShiftClose>(body.shifts);
  const stockAdjustments = arr<StockAdjustment>(body.stockAdjustments);
  const audit = arr<AuditEntry>(body.audit);
  const paymentIntents = arr<PaymentIntent>(body.paymentIntents);

  for (const p of products) {
    if (!p?.id || !p.name || !Number.isFinite(p.rate) || p.rate < 0 || (p.stockQty != null && (!Number.isFinite(p.stockQty) || p.stockQty < -10_000_000))) {
      return bad(`Product ${p?.id ?? '?'} is invalid`);
    }
    if (p.barcode != null && (typeof p.barcode !== 'string' || p.barcode.length > 64)) return bad(`Product ${p.id} barcode is invalid`);
  }
  for (const u of udhar) {
    if (!u?.id || !u.billId || !Number.isFinite(u.amount) || u.amount < 0) return bad(`Udhar ${u?.id ?? '?'} is invalid`);
  }
  // Integrity: never trust client totals. Recompute subtotal/tax; round-off is the only client-chosen part (bounded by rounding mode).
  for (const b of bills) {
    const lines = b.lines ?? [];
    const expected = lines.reduce((s, l) => s + srvLineTotal(l), 0);
    if (b.subtotal !== expected) return bad(`Bill ${b.id} subtotal does not reconcile`);
    const discount = b.discount ?? 0;
    if (!isInt(discount) || discount < 0 || discount > expected) return bad(`Bill ${b.id} discount is invalid`);
    const discounted = expected - discount;
    if (!isInt(b.total) || b.total < 0 || b.roundOff !== b.total - discounted || Math.abs(b.roundOff) > 50) {
      return bad(`Bill ${b.id} totals do not reconcile`);
    }
    if (!['cash', 'upi', 'udhar', 'split'].includes(b.mode)) return bad(`Bill ${b.id} has an unknown payment mode`);
    if (b.mode === 'split') {
      const err = validatePayments(b.payments, b.total);
      if (err) return bad(`Bill ${b.id}: ${err}`);
    }
    if (b.status != null && !['preparing', 'ready', 'delivered'].includes(b.status)) return bad(`Bill ${b.id} status is invalid`);
  }
  for (const p of udharPayments) {
    if (!p?.id || !p.udharId || !isInt(p.amount) || p.amount <= 0) return bad(`Udhar payment ${p?.id ?? '?'} is invalid`);
  }
  for (const r of returns) {
    if (!r?.id || !r.billId || !Array.isArray(r.lines) || !isInt(r.refundAmount) || r.refundAmount < 0 || (r.method !== 'cash' && r.method !== 'upi')) {
      return bad(`Return ${r?.id ?? '?'} is invalid`);
    }
  }
  for (const s of shifts) {
    if (!s?.id || !s.day || !Number.isFinite(s.countedCash) || !Number.isFinite(s.expectedCash) || !Number.isFinite(s.totalSales)) {
      return bad(`Shift ${s?.id ?? '?'} is invalid`);
    }
  }
  for (const a of stockAdjustments) {
    if (!a?.id || !a.pid || (a.kind !== 'wastage' && a.kind !== 'count') || !isInt(a.qty) || !Number.isFinite(a.value)) {
      return bad(`Stock adjustment ${a?.id ?? '?'} is invalid`);
    }
  }
  for (const e of audit) {
    if (!e?.id || !Number.isFinite(e.ts) || typeof e.action !== 'string' || typeof e.detail !== 'string') {
      return bad(`Audit entry ${e?.id ?? '?'} is invalid`);
    }
  }
  for (const i of paymentIntents) {
    if (!i?.id || !isInt(i.amount) || i.amount < 0 || typeof i.status !== 'string') {
      return bad(`Payment intent ${i?.id ?? '?'} is invalid`);
    }
  }
  const dayKey = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day)
    ? body.day
    : new Date().toLocaleDateString('en-CA');
  try {
    const pool = await getPool();
    if (!pool) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
    const client = await pool.connect();
    let sharedToken = 100;
    try {
      await client.query('BEGIN');
      for (const p of products) {
        await client.query(
          `INSERT INTO pos_products (id,sku,name,emoji,category,unit,rate,updated_at,variant_label,pack_qty,hsn,gst_rate,aliases,description,stock_qty,active,barcode)
           VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0),$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17)
           ON CONFLICT (id) DO UPDATE SET sku=EXCLUDED.sku, name=EXCLUDED.name, emoji=EXCLUDED.emoji, category=EXCLUDED.category, unit=EXCLUDED.unit, rate=EXCLUDED.rate, updated_at=EXCLUDED.updated_at,
             variant_label=EXCLUDED.variant_label, pack_qty=EXCLUDED.pack_qty, hsn=EXCLUDED.hsn, gst_rate=EXCLUDED.gst_rate, aliases=EXCLUDED.aliases,
             description=EXCLUDED.description, stock_qty=EXCLUDED.stock_qty, active=EXCLUDED.active, barcode=EXCLUDED.barcode
           WHERE pos_products.updated_at <= EXCLUDED.updated_at`,
          [p.id, p.sku ?? null, p.name, p.emoji, p.category, p.unit, p.rate, p.updatedAt, p.variantLabel ?? null, p.packQty ?? null, p.hsn ?? null, p.gstRate ?? 0, JSON.stringify(p.aliases ?? []), p.description ?? null, p.stockQty ?? null, p.active !== 0, p.barcode ?? null]);
      }
      for (const b of bills) {
        const discount = b.discount ?? 0;
        const tax = srvTax(b.lines ?? [], discount);
        const inter = b.interState === true;
        const cgst = inter ? 0 : Math.round(tax.taxTotal / 2);
        const sgst = inter ? 0 : tax.taxTotal - cgst;
        const igst = inter ? tax.taxTotal : 0;
        const payments = Array.isArray(b.payments) && b.payments.length ? JSON.stringify(b.payments) : null;
        await client.query(
          `INSERT INTO pos_bills (id,token,day,created_at,mode,subtotal,discount,discount_kind,discount_value,round_off,total,tendered,payments,status,
             customer_name,customer_phone,lines,tax_total,cgst,sgst,igst,shop_name,gstin,cashier,voided,void_reason,voided_at,inter_state,counter_id,counter_name)
           VALUES ($1,$2,$3,to_timestamp($4/1000.0),$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17::jsonb,$18,$19,$20,$21,$22,$23,$24,$25,$26,
             CASE WHEN $27::bigint IS NULL THEN NULL ELSE to_timestamp($27::bigint/1000.0) END,$28,$29,$30)
           ON CONFLICT (id) DO UPDATE SET voided=EXCLUDED.voided, void_reason=EXCLUDED.void_reason, voided_at=EXCLUDED.voided_at,
             status=EXCLUDED.status, counter_id=EXCLUDED.counter_id, counter_name=EXCLUDED.counter_name`,
          [b.id, b.token, b.day, b.createdAt, b.mode, b.subtotal, discount, discount > 0 ? b.discountKind ?? null : null,
           discount > 0 ? b.discountValue ?? null : null, b.roundOff, b.total, b.tendered, payments, b.status ?? 'preparing',
           b.customerName, b.customerPhone, JSON.stringify(b.lines ?? []), tax.taxTotal, cgst, sgst, igst,
           b.shopName ?? null, b.gstin ?? null, b.cashier ?? null, b.voided === 1, b.voidReason ?? null, b.voidedAt ?? null,
           inter, b.counterId ?? null, b.counterName ?? null]);
      }
      for (const u of udhar) {
        await client.query(
          `INSERT INTO pos_udhar (id,bill_id,name,phone,amount,paid_amount,created_at,settled,settled_at,updated_at,voided,last_reminded_at)
           VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8,CASE WHEN $9::bigint IS NULL THEN NULL ELSE to_timestamp($9::bigint/1000.0) END,to_timestamp($10/1000.0),$11,
             CASE WHEN $12::bigint IS NULL THEN NULL ELSE to_timestamp($12::bigint/1000.0) END)
           ON CONFLICT (id) DO UPDATE SET amount=EXCLUDED.amount, paid_amount=EXCLUDED.paid_amount, settled=EXCLUDED.settled, settled_at=EXCLUDED.settled_at,
             updated_at=EXCLUDED.updated_at, voided=EXCLUDED.voided, last_reminded_at=EXCLUDED.last_reminded_at
           WHERE pos_udhar.updated_at <= EXCLUDED.updated_at`,
          [u.id, u.billId, u.name, u.phone, u.amount, u.paidAmount ?? (u.settled ? u.amount : 0), u.createdAt, u.settled === 1, u.settledAt, u.updatedAt, u.voided === 1, u.lastRemindedAt ?? null]);
      }
      for (const p of udharPayments) {
        await client.query(
          `INSERT INTO pos_udhar_payments (id,udhar_id,amount,created_at,note,mode) VALUES ($1,$2,$3,to_timestamp($4/1000.0),$5,$6)
           ON CONFLICT (id) DO NOTHING`,
          [p.id, p.udharId, p.amount, p.createdAt, p.note ?? null, p.mode ?? 'cash']);
      }
      for (const r of returns) {
        await client.query(
          `INSERT INTO pos_returns (id,bill_id,token,day,created_at,lines,refund_amount,method,reason,restocked,cashier)
           VALUES ($1,$2,$3,$4,to_timestamp($5/1000.0),$6::jsonb,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
          [r.id, r.billId, r.token, r.day, r.createdAt, JSON.stringify(r.lines), r.refundAmount, r.method, r.reason ?? null, r.restocked === true, r.cashier ?? null]);
      }
      for (const s of shifts) {
        await client.query(
          `INSERT INTO pos_shifts (id,day,opened_at,closed_at,opening_float,counted_cash,expected_cash,difference,cash_sales,upi_sales,udhar_sales,cash_refunds,cash_udhar_payments,total_sales,refunds,notes,closed_by)
           VALUES ($1,$2,to_timestamp($3/1000.0),to_timestamp($4/1000.0),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT (id) DO NOTHING`,
          [s.id, s.day, s.openedAt, s.closedAt, s.openingFloat, s.countedCash, s.expectedCash, s.difference, s.cashSales, s.upiSales,
           s.udharSales, s.cashRefunds, s.cashUdharPayments, s.totalSales, s.refunds, s.notes ?? null, s.closedBy ?? null]);
      }
      for (const a of stockAdjustments) {
        await client.query(
          `INSERT INTO pos_stock_adjustments (id,pid,name,unit,kind,qty,value,reason,note,created_at,actor,stock_before,stock_after)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10/1000.0),$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
          [a.id, a.pid, a.name, a.unit, a.kind, a.qty, a.value, a.reason ?? null, a.note ?? null, a.createdAt, a.actor ?? null, a.stockBefore ?? null, a.stockAfter ?? null]);
      }
      for (const e of audit) {
        await client.query(
          `INSERT INTO pos_audit (id,ts,actor,action,entity_id,detail) VALUES ($1,to_timestamp($2/1000.0),$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
          [e.id, e.ts, e.actor ?? 'local', e.action, e.entityId ?? null, e.detail.slice(0, 2000)]);
      }
      for (const i of paymentIntents) {
        await client.query(
          `INSERT INTO pos_payment_intents (id,bill_id,amount,status,created_at,paid_at,provider_ref)
           VALUES ($1,$2,$3,$4,to_timestamp($5/1000.0),CASE WHEN $6::bigint IS NULL THEN NULL ELSE to_timestamp($6::bigint/1000.0) END,$7)
           ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, paid_at=EXCLUDED.paid_at, provider_ref=EXCLUDED.provider_ref`,
          [i.id, i.billId ?? null, i.amount, i.status, i.createdAt, i.paidAt ?? null, i.providerRef ?? null]);
      }
      const dayRes = await client.query<{ max: number | string | null }>(
        `SELECT COALESCE(MAX(token), 100) AS max FROM pos_bills WHERE day = $1::date`, [dayKey],
      );
      sharedToken = Number(dayRes.rows[0]?.max ?? 100);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    return NextResponse.json({
      ok: true, products: products.length, bills: bills.length, udhar: udhar.length,
      udharPayments: udharPayments.length, returns: returns.length, shifts: shifts.length,
      stockAdjustments: stockAdjustments.length, audit: audit.length, paymentIntents: paymentIntents.length,
      sharedToken, sharedTokenDay: dayKey,
    });
  } catch (e) {
    g.vposPool = undefined; g.vposReady = undefined;
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Sync failed' }, { status: 500 });
  }
}
