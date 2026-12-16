import { NextResponse } from 'next/server';
import { createConnection } from 'node:net';
import { auth } from '@/auth';
import type { Bill, Settings } from '@/lib/pos';
import { buildEscPos } from '@/lib/escpos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Send an ESC/POS receipt byte stream to a network thermal printer over raw TCP. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { bill?: Bill; settings?: Settings; openDrawer?: boolean };
  try { body = (await req.json()) as typeof body; } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const { bill, settings, openDrawer = false } = body;
  if (!bill) return NextResponse.json({ error: 'bill is required' }, { status: 400 });
  const s: Settings = settings ?? ({} as Settings);
  const host = s.printerHost;
  const port = Number(s.printerPort) || 9100;
  if (!host || typeof host !== 'string' || !host.trim()) {
    return NextResponse.json({ error: 'Printer host not configured in Settings' }, { status: 400 });
  }

  let bytes: Uint8Array;
  try { bytes = buildEscPos(bill, s, { openDrawer }); } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to build receipt' }, { status: 500 });
  }

  return new Promise<NextResponse>((resolve) => {
    let settled = false;
    const finish = (res: NextResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const socket = createConnection({ host: host.trim(), port }, () => {
      socket.write(bytes, (err?: Error | null) => {
        if (err) { socket.destroy(); finish(NextResponse.json({ ok: false, error: err.message }, { status: 502 })); return; }
        socket.end();
      });
    });
    const timer = setTimeout(() => {
      socket.destroy();
      finish(NextResponse.json({ ok: false, error: 'Printer connection timed out' }, { status: 504 }));
    }, 8000);
    socket.on('error', (err: Error) => {
      finish(NextResponse.json({ ok: false, error: `Printer unreachable: ${err.message}` }, { status: 502 }));
    });
    socket.on('close', () => {
      finish(NextResponse.json({ ok: true }));
    });
  });
}
