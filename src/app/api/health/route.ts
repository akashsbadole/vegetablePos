import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Liveness only — reveals nothing about shop data. Used by self-host monitoring/uptime checks. */
export function GET() {
  return NextResponse.json(
    { ok: true, syncDb: process.env.DATABASE_URL ? 'configured' : 'none' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
