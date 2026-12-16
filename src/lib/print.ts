import type { Bill, Settings } from './pos';

export type PrintOutcome = { ok: true; via: 'network' | 'browser' } | { ok: false; error: string };

/** Send a bill to a network ESC/POS printer through the server's /api/print route. */
export async function printBillNetwork(bill: Bill, settings: Settings, openDrawer = false): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bill, settings, openDrawer }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      return { ok: false, error: body.error ?? `Printer error (${res.status})` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Printer server unreachable' };
  }
}
