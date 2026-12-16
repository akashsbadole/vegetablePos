'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, LayoutGrid, Leaf, ListOrdered, LogOut, Package, Settings as SettingsIcon, Users, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { db } from '@/lib/pos';

const LINKS = [
  { href: '/', label: 'Counter', icon: LayoutGrid },
  { href: '/dashboard', label: 'Dashboard', icon: BarChart3 },
  { href: '/queue', label: 'Queue', icon: ListOrdered },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/products', label: 'Products', icon: Package },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { data: session } = useSession();
  const shop = useLiveQuery(() => db.settings.get('app'), []);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (path === '/login') return <div className="flex h-dvh flex-col bg-surface">{children}</div>;
  const links = LINKS.filter((l) => role !== 'staff' || l.href === '/' || l.href === '/dashboard' || l.href === '/queue');
  const shopName = shop?.value.shopName || 'Sabzi Mandi';
  return (
    <div className="flex h-dvh flex-col bg-surface">
      <header className="z-40 flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container-lowest px-3 py-1.5 print:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded bg-primary text-on-primary" aria-hidden="true"><Leaf size={17} /></span>
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span className="hidden font-display text-[15px] font-bold leading-tight sm:inline">Sabzi POS</span>
            <span className="hidden text-outline-variant md:inline" aria-hidden="true">/</span>
            <span className="hidden max-w-[160px] truncate text-sm text-on-surface-variant md:inline" title={shopName}>{shopName}</span>
            <span className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold lg:inline-flex ${online ? 'bg-secondary-container text-on-secondary-container' : 'bg-hold-container text-on-hold-container'}`}>
              {online ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}{online ? 'Online · Local' : 'Offline · Saved locally'}
            </span>
          </span>
        </div>
        <nav aria-label="Main" className="flex min-w-0 flex-1 items-center justify-start gap-1 overflow-x-auto px-1 sm:justify-center">
          {links.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? path === '/' : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded px-3 text-sm font-semibold transition ${active ? 'bg-primary font-headline text-on-primary' : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'}`}>
                <Icon size={17} aria-hidden="true" />{label}
              </Link>
            );
          })}
        </nav>
        {session?.user && (
          <div className="flex shrink-0 items-center gap-2 border-l border-outline-variant pl-2">
            <span className="hidden max-w-[150px] truncate text-sm text-on-surface-variant md:inline" title={session.user.email ?? undefined}>
              {session.user.name ?? session.user.email}{role === 'staff' ? ' · Staff' : ''}
            </span>
            <button onClick={() => void signOut({ redirectTo: '/login' })} aria-label="Sign out" title="Sign out" className="grid h-10 w-10 place-items-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition hover:bg-surface-container">
              <LogOut size={17} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
