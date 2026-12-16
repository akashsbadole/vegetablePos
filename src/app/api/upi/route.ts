import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { auth } from '@/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const g = globalThis as unknown as { vposUpiPool?: Pool; vposUpiReady?: Promise<unknown> };

async function getPool(): Promise<Pool | null> {
  if (!process.env.DATABASE_URL) return null;
  if (!g.vposUpiPool) {
    g.vposUpiPool = new Pool({
      connectionString: process.env.DATABASE_URL, max: 2,
      ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: process.env.PGSSL_INSECURE !== 'true' } : undefined,
    });
    g.vposUpiReady = g.vposUpiPool.query(`CREATE TABLE IF NOT EXISTS pos_payment_intents (
      id text PRIMARY KEY, bill_id text, amount integer NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL,
      paid_at timestamptz, provider_ref text
    ); CREATE INDEX IF NOT EXISTS pos_payment_intents_ref_idx ON pos_payment_intents (provider_ref);`);
  }
  await g.vposUpiReady;
  return g.vposUpiPool;
}

const configured = (): boolean => Boolean(process.env.UPI_AUTO_CONFIRM_SECRET);
const unavailable = () => NextResponse.json(
  { error: 'UPI auto-confirmation is not configured. Set DATABASE_URL and UPI_AUTO_CONFIRM_SECRET (see README).' },
  { status: 503 },
);

interface IntentRow { id: string; amount: number; status: string; provider_ref: string | null }

/** Create a pending UPI payment intent that a signed payment-notification webhook can mark paid. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!configured()) return unavailable();

  let body: { amount?: unknown; ref?: unknown };
  try { body = (await req.json()) as typeof body; } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const amount = typeof body.amount === 'number' && Number.isInteger(body.amount) ? body.amount : NaN;
  const ref = typeof body.ref === 'string' ? body.ref.trim() : '';
  if (!Number.isInteger(amount) || amount <= 0 || amount > 10_000_000_00) {
    return NextResponse.json({ error: 'amount must be a positive integer in paise' }, { status: 400 });
  }
  if (!ref || ref.length > 64) return NextResponse.json({ error: 'ref is required (max 64 chars)' }, { status: 400 });

  const pool = await getPool();
  if (!pool) return unavailable();

  const id = `upi-${randomUUID()}`;
  try {
    // Re-use an existing pending intent for the same client ref + amount (retries / double mount).
    const existing = await pool.query<IntentRow>(
      `SELECT id, amount, status, provider_ref FROM pos_payment_intents
       WHERE provider_ref = $1 AND amount = $2 AND status = 'pending' ORDER BY created_at DESC LIMIT 1`, [ref, amount]);
    if (existing.rows[0]) {
      return NextResponse.json({ id: existing.rows[0].id, status: existing.rows[0].status, ref });
    }
    await pool.query(
      `INSERT INTO pos_payment_intents (id, bill_id, amount, status, created_at, paid_at, provider_ref)
       VALUES ($1, NULL, $2, 'pending', $3, NULL, $4)`, [id, amount, new Date().toISOString(), ref]);
    return NextResponse.json({ id, status: 'pending', ref });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to create UPI intent' }, { status: 500 });
  }
}

/** Poll a UPI intent's status. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('id')?.trim() ?? '';
  if (!id || id.length > 80) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  if (!configured()) return unavailable();
  const pool = await getPool();
  if (!pool) return unavailable();

  try {
    const res = await pool.query<IntentRow>(
      `SELECT id, amount, status, provider_ref FROM pos_payment_intents WHERE id = $1`, [id]);
    const row = res.rows[0];
    if (!row) return NextResponse.json({ error: 'Payment intent not found' }, { status: 404 });
    return NextResponse.json({ id: row.id, status: row.status, ref: row.provider_ref ?? undefined, amount: Number(row.amount) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to read UPI intent' }, { status: 500 });
  }
}
