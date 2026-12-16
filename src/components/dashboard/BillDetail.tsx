'use client';
import { useState } from 'react';
import { Ban, Printer, Share2 } from 'lucide-react';
import { type Bill, type Settings, billText } from '@/lib/pos';
import { Button, Input } from '@/components/ui/primitives';

export async function shareBill(b: Bill, settings: Settings): Promise<void> {
  const text = billText(b, settings);
  if (navigator.share) { try { await navigator.share({ title: `${settings.shopName} — Order #${b.token}`, text }); return; } catch { /* cancelled */ } }
  if (b.customerPhone) { window.open(`https://wa.me/${b.customerPhone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`, '_blank'); return; }
  try { await navigator.clipboard.writeText(text); } catch { /* unavailable */ }
}

/** Share a report text by email (mailto) or WhatsApp (wa.me). Returns the channel used. */
export function shareReport(text: string, shopName: string, toEmail?: string, toWhatsapp?: string): 'email' | 'whatsapp' | 'clipboard' {
  const subject = `${shopName} — End-of-Day Report`;
  if (toEmail) { window.open(`mailto:${toEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`, '_blank'); return 'email'; }
  if (toWhatsapp) { window.open(`https://wa.me/${String(toWhatsapp).replace(/[^\d+]/g, '')}?text=${encodeURIComponent(text)}`, '_blank'); return 'whatsapp'; }
  try { navigator.clipboard.writeText(text); return 'clipboard'; } catch { return 'clipboard'; }
}

export default function BillDetail({ bill, settings, onPrint, onVoid, canVoid }: { bill: Bill; settings: Settings; onPrint: (b: Bill) => void; onVoid?: (b: Bill, reason: string) => void; canVoid?: boolean }) {
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="bill-detail">
      <pre className="whitespace-pre-wrap font-sans text-sm font-semibold text-slate-800">{billText(bill, settings)}</pre>
      {bill.cashier && <p className="mt-1 text-xs font-semibold text-slate-500">Cashier: {bill.cashier}</p>}
      {bill.voided === 1 && <p className="mt-1 text-xs font-bold text-red-700">Voided{ bill.voidedAt ? ` · ${new Date(bill.voidedAt).toLocaleString('en-IN')}` : ''}{bill.voidReason ? ` · ${bill.voidReason}` : ''}</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => onPrint(bill)}><Printer size={18} /> Print</Button>
        <Button variant="secondary" onClick={() => void shareBill(bill, settings)}><Share2 size={18} /> Share</Button>
      </div>
      {canVoid && bill.voided !== 1 && onVoid && !voiding && (
        <Button variant="ghost" className="mt-2 min-h-[44px] w-full text-red-700 ring-1 ring-red-200" onClick={() => setVoiding(true)}><Ban size={17} /> Void bill</Button>
      )}
      {canVoid && bill.voided !== 1 && onVoid && voiding && (
        <div className="mt-2 space-y-2 rounded-lg bg-white p-2 ring-1 ring-red-200">
          <label className="block text-sm font-bold text-slate-600">Reason for voiding
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong item charged" className="mt-1" />
          </label>
          <p className="text-xs font-medium text-slate-500">Stock is restored and the bill stops counting in sales reports. History is kept.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setVoiding(false)}>Cancel</Button>
            <Button onClick={() => { onVoid(bill, reason); setVoiding(false); setReason(''); }}>Confirm void</Button>
          </div>
        </div>
      )}
    </div>
  );
}
