import type { Metadata, Viewport } from 'next';
import { SessionProvider } from 'next-auth/react';
import AppShell from '@/components/shell/AppShell';
import './globals.css';

export const metadata: Metadata = { title: 'Sabzi POS', description: 'Offline-first vegetable shop billing', manifest: '/manifest.json' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, themeColor: '#059669' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@500;600;700&family=Red+Hat+Mono:wght@500&family=Red+Hat+Text:wght@600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-surface font-body text-on-surface antialiased"><SessionProvider><AppShell>{children}</AppShell></SessionProvider></body>
    </html>
  );
}
