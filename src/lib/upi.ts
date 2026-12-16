import { db, type PaymentIntent } from './pos';

export interface UpiIntentResponse { id: string; status: PaymentIntent['status']; ref?: string }

/** True when auto-confirmation can work (local DB check is not needed — server answers 503 when unconfigured). */
export const UPI_POLL_MS = 2500;

export async function createUpiIntent(amount: number, ref: string): Promise<{ intent?: UpiIntentResponse; unavailable?: string }> {
  try {
    const res = await fetch('/api/upi', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, ref }),
    });
    if (res.status === 503) return { unavailable: 'Auto-confirm is not configured on this server — confirm manually after checking your UPI app.' };
    if (!res.ok) return { unavailable: 'Auto-confirm unavailable — confirm manually after checking your UPI app.' };
    return { intent: await res.json() as UpiIntentResponse };
  } catch {
    return { unavailable: 'Offline — confirm manually after checking your UPI app.' };
  }
}

export async function fetchUpiIntent(id: string): Promise<UpiIntentResponse | null> {
  try {
    const res = await fetch(`/api/upi?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return await res.json() as UpiIntentResponse;
  } catch { return null; }
}

/** Record a locally confirmed UPI intent row (for audit/backup even without Postgres). */
export async function recordLocalIntent(p: { id?: string; billId?: string; amount: number; ref?: string }): Promise<void> {
  try {
    const now = Date.now();
    const row: PaymentIntent = {
      id: p.id || `local-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      billId: p.billId, amount: p.amount, status: 'paid', createdAt: now, paidAt: now,
      providerRef: p.ref, synced: 0,
    };
    await db.paymentIntents.put(row);
  } catch { /* intent history must never block checkout */ }
}
