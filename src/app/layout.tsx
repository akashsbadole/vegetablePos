import type { Metadata, Viewport } from 'next';
import AppShell from '@/components/shell/AppShell';
import './globals.css';

export const metadata: Metadata = { title: 'Sabzi POS', description: 'Offline-first vegetable shop billing', manifest: '/manifest.json' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, themeColor: '#059669' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 font-sans text-slate-900 antialiased">{<AppShell>{children}</AppShell>}</body>
    </html>
  );
}
