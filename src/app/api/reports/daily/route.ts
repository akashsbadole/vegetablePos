import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { Pool } from 'pg';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const srvLineTotal = (l: { rate: number; qty: number }): number => Math.round((l.rate * l.qty) / 1000);
const money = (p: number): string => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const today = (): string => new Date().toLocaleDateString('en-CA');

const g = globalThis as unknown as { vposPool?: Pool; vposReady?: Promise<unknown> };
async function getPool(): Promise<Pool | null> {
  if (!process.env.DATABASE_URL) return null;
  if (!g.vposPool) {
    g.vposPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: process.env.PGSSL_INSECURE !== 'true' } : undefined });
    g.vposReady = g.vposPool.query(`CREATE TABLE IF NOT EXISTS pos_bills (
      id text PRIMARY KEY, token integer NOT NULL, day date NOT NULL, created_at timestamptz NOT NULL, mode text NOT NULL,
      subtotal integer NOT NULL, round_off integer NOT NULL, total integer NOT NULL, tendered integer,
      customer_name text, customer_phone text, lines jsonb NOT NULL, tax_total integer NOT NULL DEFAULT 0,
      cgst integer NOT NULL DEFAULT 0, sgst integer NOT NULL DEFAULT 0, igst integer NOT NULL DEFAULT 0,
      shop_name text, gstin text, cashier text, voided boolean NOT NULL DEFAULT false, void_reason text,
      inter_state boolean NOT NULL DEFAULT false, discount integer NOT NULL DEFAULT 0
    ); CREATE INDEX IF NOT EXISTS pos_bills_day_idx ON pos_bills (day);`);
  }
  await g.vposReady;
  return g.vposPool;
}

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const pool = await getPool();
  if (!pool) return NextResponse.json({ error: 'DATABASE_URL not configured — reports cannot run server-side without Postgres sync' }, { status: 503 });

  const day = today();
  const shopName = process.env.VPOS_SHOP_NAME || 'Sabzi Mandi';
  const gstin = process.env.VPOS_GSTIN || '';
  const reportEmail = process.env.REPORT_EMAIL || '';
  const reportWhatsapp = process.env.REPORT_WHATSAPP || '';

  let rows: any[] = [];
  try {
    const res = await pool.query(`SELECT id, token, day, created_at, mode, subtotal, round_off, total, tendered,
      customer_name, customer_phone, lines, tax_total, cgst, sgst, igst, discount, voided
      FROM pos_bills WHERE day = $1 AND voided = false ORDER BY created_at`, [day]);
    rows = res.rows;
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to read bills' }, { status: 500 });
  }

  // Build report
  const sales = rows.reduce((s, b) => s + Number(b.total), 0);
  const taxCollected = rows.reduce((s, b) => s + Number(b.tax_total ?? 0), 0);
  const discountTotal = rows.reduce((s, b) => s + Number(b.discount ?? 0), 0);
  const itemCount = rows.reduce((s, b) => s + (Array.isArray(b.lines) ? b.lines.length : 0), 0);
  const modeAcc: Record<string, { amount: number; bills: Set<string> }> = { cash: { amount: 0, bills: new Set() }, upi: { amount: 0, bills: new Set() }, udhar: { amount: 0, bills: new Set() } };
  const productAcc: Record<string, { name: string; revenue: number }> = {};
  for (const b of rows) {
    const m = modeAcc[b.mode as string];
    if (m) { m.amount += Number(b.total); m.bills.add(b.id); }
    for (const l of (Array.isArray(b.lines) ? b.lines : [])) {
      const key = l.pid || l.name;
      const a = productAcc[key] || { name: l.name, revenue: 0 };
      a.revenue += srvLineTotal(l);
      productAcc[key] = a;
    }
  }
  const modes = ['cash', 'upi', 'udhar'].map((mode) => ({ mode, amount: modeAcc[mode].amount, bills: modeAcc[mode].bills.size }));
  const top = Object.values(productAcc).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  const lines: string[] = [];
  lines.push(shopName);
  if (gstin) lines.push(`GSTIN: ${gstin}`);
  lines.push(`Daily Sales Report · ${day}`);
  lines.push('---');
  lines.push(`Total sales: ${money(sales)}  (${rows.length} bill${rows.length === 1 ? '' : 's'} · ${itemCount} item${itemCount === 1 ? '' : 's'})`);
  if (discountTotal) lines.push(`Discounts given: ${money(discountTotal)}`);
  lines.push(`Average bill: ${money(rows.length ? Math.round(sales / rows.length) : 0)}`);
  lines.push(`Tax collected: ${money(taxCollected)}`);
  lines.push('');
  lines.push('Payment modes:');
  for (const m of modes) lines.push(`  ${m.mode.charAt(0).toUpperCase() + m.mode.slice(1)}: ${money(m.amount)} (${m.bills} bill${m.bills === 1 ? '' : 's'})`);
  lines.push('');
  lines.push('Top products:');
  for (const t of top) lines.push(`  ${t.name}: ${money(t.revenue)}`);
  lines.push('');
  lines.push(`-- ${shopName} (Veg POS)`);
  const report = lines.join('\n');

  const subject = encodeURIComponent(`${shopName} — Daily Sales Report ${day}`);
  const body = encodeURIComponent(report);
  const mailtoUrl = reportEmail ? `mailto:${reportEmail}?subject=${subject}&body=${body}` : '';
  const whatsappUrl = reportWhatsapp ? `https://wa.me/${String(reportWhatsapp).replace(/[^\d+]/g, '')}?text=${body}` : '';

  return NextResponse.json({
    ok: true, day, shopName, report, mailtoUrl, whatsappUrl,
    hasEmail: Boolean(reportEmail), hasWhatsapp: Boolean(reportWhatsapp),
    sentAt: new Date().toISOString(),
  });
}
