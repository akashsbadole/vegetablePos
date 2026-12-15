'use client';
import { Printer, Share2 } from 'lucide-react';
import { type Bill, type Settings, billText } from '@/lib/pos';
import { Button } from '@/components/ui/primitives';

export async function shareBill(b: Bill, settings: Settings): Promise<void> {
  const text = billText(b, settings);
  if (navigator.share) { try { await navigator.share({ title: `${settings.shopName} — Order #${b.token}`, text }); return; } catch { /* cancelled */ } }
  if (b.customerPhone) { window.open(`https://wa.me/${b.customerPhone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`, '_blank'); return; }
  try { await navigator.clipboard.writeText(text); } catch { /* unavailable */ }
}

export default function BillDetail({ bill, settings, onPrint }: { bill: Bill; settings: Settings; onPrint: (b: Bill) => void }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="bill-detail">
      <pre className="whitespace-pre-wrap font-sans text-sm font-semibold text-slate-800">{billText(bill, settings)}</pre>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button onClick={() => onPrint(bill)}><Printer size={18} /> Print</Button>
        <Button variant="secondary" onClick={() => void shareBill(bill, settings)}><Share2 size={18} /> Share</Button>
      </div>
    </div>
  );
}
