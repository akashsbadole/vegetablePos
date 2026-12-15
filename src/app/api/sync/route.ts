import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import type { Bill, Product, Udhar } from '@/lib/pos';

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
);`;

const g = globalThis as unknown as { vposPool?: Pool; vposReady?: Promise<unknown> };

async function getPool(): Promise<Pool | null> {
  if (!process.env.DATABASE_URL) return null;
  if (!g.vposPool) {
    g.vposPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined });
    g.vposReady = g.vposPool.query(SCHEMA);
  }
  await g.vposReady;
  return g.vposPool;
}

export async function POST(req: Request) {
  let body: { products?: Product[]; bills?: Bill[]; udhar?: Udhar[] };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const products = Array.isArray(body.products) ? body.products : [];
  const bills = Array.isArray(body.bills) ? body.bills : [];
  const udhar = Array.isArray(body.udhar) ? body.udhar : [];
  try {
    const pool = await getPool();
    if (!pool) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const p of products) {
        await client.query(
          `INSERT INTO pos_products (id,name,emoji,category,unit,rate,updated_at) VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0))
           ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, emoji=EXCLUDED.emoji, category=EXCLUDED.category, unit=EXCLUDED.unit, rate=EXCLUDED.rate, updated_at=EXCLUDED.updated_at
           WHERE pos_products.updated_at <= EXCLUDED.updated_at`,
          [p.id, p.name, p.emoji, p.category, p.unit, p.rate, p.updatedAt]);
      }
      for (const b of bills) {
        await client.query(
          `INSERT INTO pos_bills (id,token,day,created_at,mode,subtotal,round_off,total,tendered,customer_name,customer_phone,lines)
           VALUES ($1,$2,$3,to_timestamp($4/1000.0),$5,$6,$7,$8,$9,$10,$11,$12::jsonb) ON CONFLICT (id) DO NOTHING`,
          [b.id, b.token, b.day, b.createdAt, b.mode, b.subtotal, b.roundOff, b.total, b.tendered, b.customerName, b.customerPhone, JSON.stringify(b.lines)]);
      }
      for (const u of udhar) {
        await client.query(
          `INSERT INTO pos_udhar (id,bill_id,name,phone,amount,created_at,settled,settled_at,updated_at)
           VALUES ($1,$2,$3,$4,$5,to_timestamp($6/1000.0),$7,CASE WHEN $8::bigint IS NULL THEN NULL ELSE to_timestamp($8::bigint/1000.0) END,to_timestamp($9/1000.0))
           ON CONFLICT (id) DO UPDATE SET settled=EXCLUDED.settled, settled_at=EXCLUDED.settled_at, updated_at=EXCLUDED.updated_at
           WHERE pos_udhar.updated_at <= EXCLUDED.updated_at`,
          [u.id, u.billId, u.name, u.phone, u.amount, u.createdAt, u.settled === 1, u.settledAt, u.updatedAt]);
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
