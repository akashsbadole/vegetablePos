import { db, today } from './pos';

export type SyncResult = 'ok' | 'nodb' | 'error' | 'auth';

/**
 * Pushes unsynced rows to Postgres via /api/sync. Local data is always the source of truth for the counter.
 * The server answers with the shared token watermark for the day so multiple counters in one group don't reuse tokens.
 */
export async function syncNow(): Promise<SyncResult> {
  const [products, bills, udhar, udharPayments, returns, shifts, stockAdjustments, audit, paymentIntents, settingsRow] = await Promise.all([
    db.products.where('dirty').equals(1).toArray(),
    db.bills.where('synced').equals(0).toArray(),
    db.udhar.where('synced').equals(0).toArray(),
    db.udharPayments.filter((x) => x.synced !== 1).toArray(),
    db.returns.filter((x) => x.synced !== 1).toArray(),
    db.shifts.filter((x) => x.synced !== 1).toArray(),
    db.stockAdjustments.filter((x) => x.synced !== 1).toArray(),
    db.audit.filter((x) => x.synced !== 1).toArray(),
    db.paymentIntents.filter((x) => x.synced !== 1).toArray(),
    db.settings.get('app'),
  ]);
  if (!products.length && !bills.length && !udhar.length && !udharPayments.length && !returns.length && !shifts.length
    && !stockAdjustments.length && !audit.length && !paymentIntents.length) return 'ok';
  const day = today();
  const counterGroup = settingsRow?.value.counterGroup?.trim() || undefined;
  const res = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      products, bills, udhar, udharPayments, returns, shifts, stockAdjustments, audit, paymentIntents,
      counterGroup, day,
    }),
  });
  if (res.status === 503) return 'nodb';
  if (res.status === 401 || res.status === 403) return 'auth';
  if (!res.ok) return 'error';
  const body = await res.json().catch(() => ({})) as { sharedToken?: unknown; sharedTokenDay?: unknown };
  const pv = new Map(products.map((p) => [p.id, p.updatedAt]));
  const uv = new Map(udhar.map((u) => [u.id, u.updatedAt]));
  const sharedDay = typeof body.sharedTokenDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.sharedTokenDay) ? body.sharedTokenDay : day;
  const sharedToken = typeof body.sharedToken === 'number' && Number.isFinite(body.sharedToken) ? body.sharedToken : null;
  await db.transaction('rw', [
    db.products, db.bills, db.udhar, db.udharPayments, db.returns, db.shifts,
    db.stockAdjustments, db.audit, db.paymentIntents, db.settings,
  ], async () => {
    if (pv.size) await db.products.where('id').anyOf([...pv.keys()]).modify((p) => { if (p.updatedAt === pv.get(p.id)) p.dirty = 0; });
    if (bills.length) await db.bills.where('id').anyOf(bills.map((b) => b.id)).modify({ synced: 1 });
    if (uv.size) await db.udhar.where('id').anyOf([...uv.keys()]).modify((u) => { if (u.updatedAt === uv.get(u.id)) u.synced = 1; });
    if (udharPayments.length) await db.udharPayments.where('id').anyOf(udharPayments.map((x) => x.id)).modify({ synced: 1 });
    if (returns.length) await db.returns.where('id').anyOf(returns.map((x) => x.id)).modify({ synced: 1 });
    if (shifts.length) await db.shifts.where('id').anyOf(shifts.map((x) => x.id)).modify({ synced: 1 });
    if (stockAdjustments.length) await db.stockAdjustments.where('id').anyOf(stockAdjustments.map((x) => x.id)).modify({ synced: 1 });
    if (audit.length) await db.audit.where('id').anyOf(audit.map((x) => x.id)).modify({ synced: 1 });
    if (paymentIntents.length) await db.paymentIntents.where('id').anyOf(paymentIntents.map((x) => x.id)).modify({ synced: 1 });
    if (sharedToken !== null) {
      const srow = await db.settings.get('app');
      if (srow) {
        const prev = srow.value.sharedTokenDay === sharedDay ? (srow.value.sharedToken ?? 0) : 0;
        const next = Math.max(prev, sharedToken);
        if (next !== srow.value.sharedToken || sharedDay !== srow.value.sharedTokenDay) {
          await db.settings.put({ key: 'app', value: { ...srow.value, sharedToken: next, sharedTokenDay: sharedDay } });
        }
      }
    }
  });
  return 'ok';
}
