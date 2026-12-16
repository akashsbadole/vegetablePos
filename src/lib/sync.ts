import { db } from './pos';

export type SyncResult = 'ok' | 'nodb' | 'error' | 'auth';

/** Pushes unsynced rows to Postgres via /api/sync. Local data is always the source of truth for the counter. */
export async function syncNow(): Promise<SyncResult> {
  const [products, bills, udhar] = await Promise.all([
    db.products.where('dirty').equals(1).toArray(),
    db.bills.where('synced').equals(0).toArray(),
    db.udhar.where('synced').equals(0).toArray(),
  ]);
  if (!products.length && !bills.length && !udhar.length) return 'ok';
  const res = await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ products, bills, udhar }) });
  if (res.status === 503) return 'nodb';
  if (res.status === 401 || res.status === 403) return 'auth';
  if (!res.ok) return 'error';
  const pv = new Map(products.map((p) => [p.id, p.updatedAt]));
  const uv = new Map(udhar.map((u) => [u.id, u.updatedAt]));
  await db.transaction('rw', db.products, db.bills, db.udhar, async () => {
    await db.products.where('id').anyOf([...pv.keys()]).modify((p) => { if (p.updatedAt === pv.get(p.id)) p.dirty = 0; });
    await db.bills.where('id').anyOf(bills.map((b) => b.id)).modify({ synced: 1 });
    await db.udhar.where('id').anyOf([...uv.keys()]).modify((u) => { if (u.updatedAt === uv.get(u.id)) u.synced = 1; });
  });
  return 'ok';
}
