'use client';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download } from 'lucide-react';
import { db, downloadCsv } from '@/lib/pos';
import { Badge, Button, Card } from '@/components/ui/primitives';

const ACTION_LABEL: Record<string, string> = {
  sale: 'Sale', void: 'Void', 'udhar-payment': 'Udhar payment', return: 'Return', 'shift-close': 'Shift close',
  wastage: 'Wastage', 'stock-count': 'Stock count', 'udhar-reminder': 'Reminder',
};

export default function AuditCard() {
  const [limit, setLimit] = useState(50);
  const entries = useLiveQuery(() => db.audit.orderBy('ts').reverse().limit(limit).toArray(), [limit]) ?? [];
  const total = useLiveQuery(() => db.audit.count(), []) ?? 0;

  const exportAudit = async () => {
    const all = await db.audit.orderBy('ts').reverse().toArray();
    downloadCsv(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Timestamp', 'Actor', 'Action', 'Entity', 'Detail'],
      ...all.map((e) => [new Date(e.ts).toLocaleString('en-IN'), e.actor, e.action, e.entityId ?? '', e.detail]),
    ]);
  };

  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">Staff activity &amp; audit log</h2>
          <p className="text-sm font-medium text-slate-500">{total} recorded action{total === 1 ? '' : 's'} on this device (sales, voids, returns, payments, reminders, wastage, shifts).</p>
        </div>
        <Button variant="secondary" onClick={() => void exportAudit()} disabled={!total}><Download size={17} /> Audit CSV</Button>
      </div>
      {entries.length === 0 && <p className="text-slate-500">No audit entries yet — they appear as bills, payments, returns and stock changes are recorded.</p>}
      <ul className="divide-y divide-slate-100">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap items-start gap-2 py-2 text-sm">
            <Badge tone="slate">{ACTION_LABEL[e.action] ?? e.action}</Badge>
            <span className="min-w-0 flex-1">
              <span className="font-semibold text-slate-800">{e.detail}</span>
              <span className="block text-xs font-medium text-slate-500">{new Date(e.ts).toLocaleString('en-IN')} · {e.actor}</span>
            </span>
          </li>
        ))}
      </ul>
      {entries.length < total && (
        <Button variant="secondary" className="mt-2 w-full" onClick={() => setLimit((n) => n + 50)}>Show older entries ({total - entries.length} more)</Button>
      )}
    </Card>
  );
}
