'use client';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { DEFAULT_SETTINGS, type Bill, type Settings, db, today } from '@/lib/pos';

const isPreparing = (b: Bill): boolean => !b.status || b.status === 'preparing';
const isReady = (b: Bill): boolean => b.status === 'ready';

export default function QueueApp() {
  const [day, setDay] = useState(today);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => { setClock(new Date()); setDay(today()); }, 1000);
    return () => clearInterval(t);
  }, []);
  const bills = useLiveQuery(() => db.bills.where('day').equals(day).toArray(), [day]) ?? [];
  const settingsRow = useLiveQuery(() => db.settings.get('app'), []);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(settingsRow?.value ?? {}) };

  const live = useMemo(() => bills.filter((b) => b.voided !== 1), [bills]);
  const ready = useMemo(() => live.filter(isReady).sort((a, b) => a.createdAt - b.createdAt), [live]);
  const preparing = useMemo(() => live.filter(isPreparing).sort((a, b) => a.createdAt - b.createdAt), [live]);
  const deliveredCount = useMemo(() => live.filter((b) => b.status === 'delivered').length, [live]);
  const tokens = (bs: Bill[]) => [...new Set(bs.map((b) => b.token))].sort((a, b) => a - b);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-slate-950 text-white">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.25em] text-emerald-300">Order queue</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-4xl">{settings.shopName}</h1>
            {settings.counterName && <p className="mt-1 text-sm font-semibold text-slate-400">{settings.counterName}</p>}
          </div>
          <div className="flex items-center gap-3">
            <time dateTime={clock.toISOString()} className="text-right font-mono text-lg font-bold tabular-nums text-slate-200 sm:text-2xl" aria-label="Current time">
              {clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              <span className="block text-xs font-semibold text-slate-400">{day}</span>
            </time>
            <Link href="/" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-white/10 px-3 text-sm font-bold text-slate-200 hover:bg-white/20">
              <ArrowLeft size={16} aria-hidden="true" /> Counter
            </Link>
          </div>
        </header>

        <section aria-labelledby="ready-heading" aria-live="polite" className="rounded-2xl bg-emerald-500/10 p-4 ring-1 ring-emerald-400/40 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id="ready-heading" className="text-lg font-extrabold uppercase tracking-wide text-emerald-300 sm:text-2xl">Ready for pickup</h2>
            <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-sm font-bold text-emerald-200">{ready.length} ready</span>
          </div>
          {ready.length === 0 ? (
            <p className="mt-6 text-center text-xl font-semibold text-slate-400 sm:text-2xl">No orders ready right now — please watch this screen.</p>
          ) : (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {tokens(ready).map((token) => {
                const b = ready.find((x) => x.token === token);
                return (
                  <li key={token} className="rounded-2xl bg-emerald-400 px-3 py-5 text-center text-slate-950 shadow-lg">
                    <span className="block text-xs font-extrabold uppercase tracking-widest text-emerald-900">Token</span>
                    <span className="mt-1 block text-6xl font-extrabold tabular-nums leading-none sm:text-7xl">{token}</span>
                    {b?.counterName && <span className="mt-2 block text-sm font-bold text-emerald-900">{b.counterName}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="preparing-heading" className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id="preparing-heading" className="text-lg font-extrabold uppercase tracking-wide text-amber-300 sm:text-xl">Preparing</h2>
            <span className="rounded-full bg-amber-400/15 px-3 py-1 text-sm font-bold text-amber-200">{preparing.length} in kitchen</span>
          </div>
          {preparing.length === 0 ? (
            <p className="mt-4 text-base font-semibold text-slate-400">No orders waiting to be prepared.</p>
          ) : (
            <ul className="mt-4 flex flex-wrap gap-2.5">
              {tokens(preparing).map((token) => (
                <li key={token} className="rounded-xl bg-slate-800 px-4 py-3 text-center ring-1 ring-white/10">
                  <span className="block text-3xl font-extrabold tabular-nums leading-none sm:text-4xl">{token}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-sm font-semibold text-slate-400">
          <p>Please collect your order when your token shows under “Ready for pickup”.</p>
          <p>{deliveredCount} delivered today · Screen updates automatically</p>
        </footer>
      </div>
    </main>
  );
}
