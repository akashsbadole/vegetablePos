'use client';
import { money } from '@/lib/pos';

export function DailyBars({ data }: { data: { day: string; total: number }[] }) {
  if (!data.length) return <p className="text-slate-500">No sales in this range.</p>;
  const max = Math.max(...data.map((d) => d.total), 1);
  const w = 640, h = 180, pad = 28;
  const bw = Math.max(6, (w - pad * 2) / data.length - 6);
  const label = `Sales by day. Highest ${money(max)} on ${data.reduce((a, b) => (b.total > a.total ? b : a)).day}. ${data.length} days with sales.`;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="w-full">
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#cbd5e1" />
        {data.map((d, i) => {
          const bh = Math.max(2, ((h - pad * 2) * d.total) / max);
          const x = pad + i * ((w - pad * 2) / data.length) + 3;
          return <rect key={d.day} x={x} y={h - pad - bh} width={bw} height={bh} rx={3} fill="#059669"><title>{`${d.day}: ${money(d.total)}`}</title></rect>;
        })}
      </svg>
      <details className="mt-1 text-sm"><summary className="cursor-pointer font-semibold text-slate-500">Data table</summary>
        <table className="mt-1 w-full text-left"><thead><tr><th>Day</th><th className="text-right">Sales</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td className="text-right tabular-nums">{money(d.total)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

const COLORS: Record<string, string> = { cash: '#059669', upi: '#4f46e5', udhar: '#e11d48' };

export function ModeDonut({ data }: { data: { mode: string; amount: number; bills: number }[] }) {
  const total = data.reduce((s, d) => s + d.amount, 0);
  if (!total) return <p className="text-slate-500">No sales in this range.</p>;
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  const label = `Payment split. ${data.map((d) => `${d.mode} ${money(d.amount)} (${d.bills} bills)`).join(', ')}.`;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 140 140" role="img" aria-label={label} className="h-36 w-36 shrink-0 -rotate-90">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#e2e8f0" strokeWidth="22" />
        {data.filter((d) => d.amount > 0).map((d) => {
          const frac = d.amount / total; const dash = frac * c; const el = <circle key={d.mode} cx="70" cy="70" r={r} fill="none" stroke={COLORS[d.mode]} strokeWidth="22" strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-offset}><title>{`${d.mode}: ${money(d.amount)}`}</title></circle>;
          offset += dash; return el;
        })}
      </svg>
      <ul className="space-y-1.5 font-semibold">
        {data.map((d) => (
          <li key={d.mode} className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: COLORS[d.mode] }} aria-hidden="true" /><span className="capitalize">{d.mode}</span><span className="tabular-nums">{money(d.amount)}</span><span className="text-slate-500">({d.bills})</span></li>
        ))}
      </ul>
    </div>
  );
}

export function TopBars({ items }: { items: { name: string; emoji: string; revenue: number }[] }) {
  if (!items.length) return <p className="text-slate-500">No sales in this range.</p>;
  const max = Math.max(...items.map((i) => i.revenue), 1);
  return (
    <ul className="space-y-2" aria-label="Top products by revenue">
      {items.map((i) => (
        <li key={i.name}>
          <div className="mb-0.5 flex justify-between text-sm font-semibold"><span><span aria-hidden="true">{i.emoji} </span>{i.name}</span><span className="tabular-nums">{money(i.revenue)}</span></div>
          <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-brand-500" style={{ width: `${Math.max(2, (i.revenue / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
