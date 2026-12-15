'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, LayoutGrid, Package, Settings as SettingsIcon } from 'lucide-react';
import type { ReactNode } from 'react';

const LINKS = [
  { href: '/', label: 'Counter', icon: LayoutGrid },
  { href: '/dashboard', label: 'Dashboard', icon: BarChart3 },
  { href: '/products', label: 'Products', icon: Package },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <header className="z-40 flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-2 shadow-sm print:hidden sm:gap-2 sm:px-4">
        <span className="mr-1 hidden items-center gap-2 py-2 text-lg font-extrabold tracking-tight text-ink sm:flex" aria-hidden="true">🥬<span className="hidden lg:inline">Sabzi POS</span></span>
        <nav aria-label="Main" className="flex min-w-0 flex-1 gap-1 overflow-x-auto py-1.5">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? path === '/' : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-[15px] font-bold transition ${active ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-ink'}`}>
                <Icon size={18} aria-hidden="true" />{label}
              </Link>
            );
          })}
        </nav>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
