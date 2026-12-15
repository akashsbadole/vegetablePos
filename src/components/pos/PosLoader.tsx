'use client';
import dynamic from 'next/dynamic';

const PosApp = dynamic(() => import('./PosApp'), {
  ssr: false,
  loading: () => <div className="grid h-dvh place-items-center text-2xl font-black">🥬 Loading counter…</div>,
});

export default function PosLoader() {
  return <PosApp />;
}
