'use client';
import { type Bill, type Settings, billChange, money, qtyText } from '@/lib/pos';

/** Print-only bill (hidden on screen). 80mm/58mm thermal first; A4 falls back with the same styles. */
export default function BillPrint({ bill, settings }: { bill: Bill | null; settings: Settings }) {
  if (!bill) return null;
  const gstin = bill.gstin ?? settings.gstin;
  const shop = bill.shopName ?? settings.shopName;
  const paper = settings.paperSize ?? '80mm';
  const pageSize = paper === 'A4' ? 'A4 auto' : `${paper} auto`;
  const discount = bill.discount ?? 0;
  const discounted = bill.subtotal - discount;
  const taxTotal = bill.taxTotal ?? 0;
  const change = billChange(bill);
  const payments = bill.payments ?? [];
  return (
    <div id="printable-bill" className="hidden print:block" aria-hidden="true">
      <style>{`@page { size: ${pageSize}; margin: 2mm; } @media print { body { background: #fff; } }`}</style>
      <div className={`font-mono text-[11px] leading-snug text-black ${paper === 'A4' ? 'mx-auto max-w-[170mm] text-[12px]' : ''}`}>
        <p className="text-center text-base font-bold">{shop}</p>
        {gstin && <p className="text-center">GSTIN: {gstin}</p>}
        {bill.voided === 1 && <p className="text-center text-base font-bold">*** VOID BILL ***</p>}
        <p className="text-center">Order #{bill.token} · {new Date(bill.createdAt).toLocaleString('en-IN')}</p>
        {bill.counterName && <p className="text-center">Counter: {bill.counterName}</p>}
        <p>--------------------------------</p>
        {bill.lines.map((l, i) => (
          <p key={i}>{l.name}{l.variantLabel ? ` (${l.variantLabel})` : ''} {qtyText(l)} x {money(l.rate)}/{l.unit} <span className="float-right">{money(Math.round((l.rate * l.qty) / 1000))}</span></p>
        ))}
        <p>--------------------------------</p>
        <p>Subtotal <span className="float-right">{money(bill.subtotal)}</span></p>
        {discount > 0 && (
          <p>Discount{bill.discountKind === 'percent' && bill.discountValue ? ` (${bill.discountValue}%)` : ''} <span className="float-right">−{money(discount)}</span></p>
        )}
        {bill.roundOff !== 0 && <p>Round-off <span className="float-right">{bill.roundOff > 0 ? '+' : '−'}{money(Math.abs(bill.roundOff))}</span></p>}
        {taxTotal > 0 ? (
          <>
            <p>Taxable <span className="float-right">{money(Math.max(0, discounted - taxTotal))}</span></p>
            {bill.igst ? <p>IGST <span className="float-right">{money(bill.igst)}</span></p> : <><p>CGST <span className="float-right">{money(bill.cgst ?? 0)}</span></p><p>SGST <span className="float-right">{money(bill.sgst ?? 0)}</span></p></>}
          </>
        ) : gstin ? <p className="text-center">Bill of Supply — GST exempt</p> : null}
        <p className="text-sm font-bold">TOTAL <span className="float-right">{money(bill.total)}</span></p>
        <p>Mode: {bill.mode.toUpperCase()}{bill.status && bill.status !== 'preparing' ? ` · ${bill.status.toUpperCase()}` : ''}</p>
        {bill.mode === 'split' && payments.length > 0 && payments.map((p, i) => (
          <p key={i}>  {p.mode.toUpperCase()}{p.ref ? ` (${p.ref})` : ''} <span className="float-right">{money(p.amount)}</span></p>
        ))}
        {bill.mode === 'cash' && bill.tendered !== null && bill.tendered !== undefined && (
          <>
            <p>Tendered <span className="float-right">{money(bill.tendered)}</span></p>
            <p>Change <span className="float-right">{money(change)}</span></p>
          </>
        )}
        {bill.mode === 'split' && change > 0 && <p>Change <span className="float-right">{money(change)}</span></p>}
        {bill.customerName && <p>Customer: {bill.customerName}{bill.customerPhone ? ` (${bill.customerPhone})` : ''}</p>}
        {bill.cashier && <p>Cashier: {bill.cashier}</p>}
        <p className="mt-2 text-center">Thank you! Visit again</p>
      </div>
    </div>
  );
}
