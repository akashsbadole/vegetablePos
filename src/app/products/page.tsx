'use client';
import dynamic from 'next/dynamic';

const C = dynamic(() => import('@/components/products/ProductsApp'), { ssr: false, loading: () => <div className="grid min-h-[50dvh] place-items-center text-xl font-bold text-slate-500">Loading products…</div> });
export default function Page() { return <C />; }
