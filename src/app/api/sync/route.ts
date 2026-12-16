import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import { auth } from '@/auth';
import type { Bill, Line, Product, Udhar } from '@/lib/pos';

/** Server-side recomputation (kept local so this route never pulls Dexie/IndexedDB code into Node). */
const srvLineTotal = (l: Line): number => Math.round((l.rate * l.qty) / 1000);
const srvTax = (lines: Line[]): number => lines.reduce((s, l) => { const r = l.gstRate ?? 0; return s + (r > 0 ? Math.round((srvLineTotal(l) * r) / (100 + r)) : 0); }, 0);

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
CREATE UNIQUE INDEX IF NOT EXISTS pos_products_sku_idx ON pos_products (sku) WHERE sku IS NOT NULL;
ALTER TABLE pos_udhar ADD COLUMN IF NOT EXISTS paid_amount integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS tax_total integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS cgst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS sgst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS igst integer NOT NULL DEFAULT 0;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS shop_name text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS gstin text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS cashier text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS voided boolean NOT NULL DEFAULT false;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE pos_bills ADD COLUMN IF NOT EXISTS inter_state boolean NOT NULL DEFAULT false;
ALTER TABLE pos_udhar ADD COLUMN IF NOT EXISTS voided boolean NOT NULL DEFAULT false;`;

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

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const text = await req.text();
  if (text.length > 5_000_000) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
  let body: { products?: Product[]; bills?: Bill[]; udhar?: Udhar[] };
  try { body = JSON.parse(text) as typeof body; } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const products = Array.isArray(body.products) ? body.products : [];
  const bills = Array.isArray(body.bills) ? body.bills : [];
  const udhar = Array.isArray(body.udhar) ? body.udhar : [];
  for (const p of products) {
    if (!p.id || !p.name || !Number.isFinite(p.rate) || p.rate < 0 || (p.stockQty != null && (!Number.isFinite(p.stockQty) || p.stockQty < -10_000_000))) {
      return NextResponse.json({ error: `Product ${p?.id ?? '?'} is invalid` }, { status: 400 });
    }
  }
  for (const u of udhar) {
    if (!u.id || !Number.isFinite(u.amount) || u.amount < 0) {
      return NextResponse.json({ error: `Udhar ${u?.id ?? '?'} is invalid` }, { status: 400 });
    }
  }
  // Integrity: never trust client totals. Recompute subtotal/tax; round-off is the only client-chosen part (bounded by rounding mode).
  for (const b of bills) {
    const expected = (b.lines ?? []).reduce((s: number, l: Line) => s + srvLineTotal(l), 0);
    if (expected !== b.subtotal || b.roundOff !== b.total - b.subtotal || Math.abs(b.roundOff) > 50) {
      return NextResponse.json({ error: `Bill ${b.id} totals do not reconcile` }, { status: 400 });
    }
  }
  try {
    const pool = await getPool();
    if (!pool) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const p of products) {
        await client.query(
          `INSERT INTO pos_products (id,sku,name,emoji,category,unit,rate,updated_at,variant_label,pack_qty,hsn,gst_rate,aliases,description,stock_qty,active) VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0),$9,$10,$11,$12,$13::jsonb,$14,$15,$16)
           ON CONFLICT (id) DO UPDATE SET sku=EXCLUDED.sku, name=EXCLUDED.name, emoji=EXCLUDED.emoji, category=EXCLUDED.category, unit=EXCLUDED.unit, rate=EXCLUDED.rate, updated_at=EXCLUDED.updated_at,
             variant_label=EXCLUDED.variant_label, pack_qty=EXCLUDED.pack_qty, hsn=EXCLUDED.hsn, gst_rate=EXCLUDED.gst_rate, aliases=EXCLUDED.aliases,
             description=EXCLUDED.description, stock_qty=EXCLUDED.stock_qty, active=EXCLUDED.active
           WHERE pos_products.updated_at <= EXCLUDED.updated_at`,
          [p.id, p.sku ?? null, p.name, p.emoji, p.category, p.unit, p.rate, p.updatedAt, p.variantLabel ?? null, p.packQty ?? null, p.hsn ?? null, p.gstRate ?? 0, JSON.stringify(p.aliases ?? []), p.description ?? null, p.stockQty ?? null, p.active !== 0]);
      }
      for (const b of bills) {
        const taxTotal = srvTax(b.lines);
        const cgst = Math.round(taxTotal / 2);
        await client.query(
          `INSERT INTO pos_bills (id,token,day,created_at,mode,subtotal,round_off,total,tendered,customer_name,customer_phone,lines,tax_total,cgst,sgst,igst,shop_name,gstin,cashier,voided,void_reason,inter_state)
           VALUES ($1,$2,$3,to_timestamp($4/1000.0),$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
           ON CONFLICT (id) DO UPDATE SET voided=EXCLUDED.voided, void_reason=EXCLUDED.void_reason
             WHERE EXCLUDED.voided IS TRUE AND pos_bills.voided IS NOT TRUE`,
          [b.id, b.token, b.day, b.createdAt, b.mode, b.subtotal, b.roundOff, b.total, b.tendered, b.customerName, b.customerPhone, JSON.stringify(b.lines),
           taxTotal, b.interState ? 0 : cgst, b.interState ? 0 : taxTotal - cgst, b.interState ? taxTotal : 0, b.shopName ?? null, b.gstin ?? null,
           b.cashier ?? null, b.voided === 1, b.voidReason ?? null, b.interState === true]);
      }
      for (const u of udhar) {
        await client.query(
          `INSERT INTO pos_udhar (id,bill_id,name,phone,amount,paid_amount,created_at,settled,settled_at,updated_at,voided)
           VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8,CASE WHEN $9::bigint IS NULL THEN NULL ELSE to_timestamp($9::bigint/1000.0) END,to_timestamp($10/1000.0),$11)
           ON CONFLICT (id) DO UPDATE SET amount=EXCLUDED.amount, paid_amount=EXCLUDED.paid_amount, settled=EXCLUDED.settled, settled_at=EXCLUDED.settled_at, updated_at=EXCLUDED.updated_at, voided=EXCLUDED.voided
           WHERE pos_udhar.updated_at <= EXCLUDED.updated_at`,
          [u.id, u.billId, u.name, u.phone, u.amount, u.paidAmount ?? (u.settled ? u.amount : 0), u.createdAt, u.settled === 1, u.settledAt, u.updatedAt, u.voided === 1]);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    return NextResponse.json({ ok: true, products: products.length, bills: bills.length, udhar: udhar.length });
  } catch (e) {
    g.vposPool = undefined; g.vposReady = undefined;
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Sync failed' }, { status: 500 });
  }
}
