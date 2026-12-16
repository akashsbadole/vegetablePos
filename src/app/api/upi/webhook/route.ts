import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public endpoint (no session): an authenticated payment-notification forwarder
// (e.g. a UPI SMS/notification listener on the shop's phone) POSTs paid/failed events.
// Auth: x-upi-signature = hex HMAC-SHA256(rawBody, UPI_AUTO_CONFIRM_SECRET) or x-upi-token.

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
    );`);
  }
  await g.vposUpiReady;
  return g.vposUpiPool;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a); const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export async function POST(req: Request) {
  const secret = process.env.UPI_AUTO_CONFIRM_SECRET;
  if (!secret) return NextResponse.json({ error: 'UPI auto-confirmation is not configured' }, { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get('x-upi-signature')?.trim() ?? '';
  const token = req.headers.get('x-upi-token')?.trim() ?? '';
  const expected = createHmac('sha256', secret).update(raw).digest('hex');
  const authorized = (sig && safeEqual(sig, expected)) || (token && safeEqual(token, secret));
  if (!authorized) return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });

  let body: { ref?: unknown; id?: unknown; amount?: unknown; status?: unknown };
  try { body = JSON.parse(raw) as typeof body; } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const status = body.status === 'failed' ? 'failed' : body.status === 'paid' ? 'paid' : null;
  if (!status) return NextResponse.json({ error: "status must be 'paid' or 'failed'" }, { status: 400 });
  const ref = typeof body.ref === 'string' ? body.ref.trim() : '';
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!ref && !id) return NextResponse.json({ error: 'ref or id is required' }, { status: 400 });

  const pool = await getPool();
  if (!pool) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });

  try {
    const found = ref
      ? await pool.query<{ id: string; amount: number; status: string }>(
          `SELECT id, amount, status FROM pos_payment_intents WHERE provider_ref = $1 ORDER BY created_at DESC LIMIT 1`, [ref])
      : await pool.query<{ id: string; amount: number; status: string }>(
          `SELECT id, amount, status FROM pos_payment_intents WHERE id = $1`, [id]);
    const intent = found.rows[0];
    if (!intent) return NextResponse.json({ error: 'Payment intent not found' }, { status: 404 });
    if (intent.status === 'paid') return NextResponse.json({ ok: true, id: intent.id, status: 'paid' });

    if (status === 'paid') {
      const paidAmount = typeof body.amount === 'number' && Number.isFinite(body.amount) ? Math.round(body.amount) : NaN;
      if (!Number.isInteger(paidAmount) || paidAmount < Number(intent.amount)) {
        return NextResponse.json({ error: 'Amount does not match the payment intent' }, { status: 400 });
      }
    }
    await pool.query(
      `UPDATE pos_payment_intents SET status = $1, paid_at = $2 WHERE id = $3`,
      [status, status === 'paid' ? new Date().toISOString() : null, intent.id]);
    return NextResponse.json({ ok: true, id: intent.id, status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to update UPI intent' }, { status: 500 });
  }
}
