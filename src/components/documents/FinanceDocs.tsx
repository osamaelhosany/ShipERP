/**
 * A4 finance documents: receipt voucher, debit / credit note and cheque payment voucher.
 * They share the invoice layout settings (company block, colour, stamp) so all printed
 * accounting documents look alike.
 */
import React from 'react';
import { ArNote, Cheque, CompanyBrand, InvoiceLayoutTpl, Receipt, ShipERPDatabase } from '../../types/erp';
import { fromMinor, toMinor } from '../../utils/calculations';
import { fmtDate } from '../../utils/dates';
import { amountInWords } from '../../utils/words';
import { A4Sheet } from './A4Sheet';
import { DocHeader } from './MaritimeDocuments';

interface Common {
  brand?: Partial<CompanyBrand>;
  tpl?: Partial<InvoiceLayoutTpl>;
}

const Company: React.FC<Common> = ({ brand, tpl }) => {
  const name = tpl?.company || brand?.name || 'ShipERP Lines Ltd.';
  const address = tpl?.address || brand?.address || '';
  const taxNo = tpl?.tax_no || brand?.tax_no || '';
  return (
    <div className="mb-3 text-[11px] leading-tight">
      <div className="font-bold">{name}</div>
      {address && <div className="text-gray-700 whitespace-pre-line">{address}</div>}
      {taxNo && <div className="text-gray-700">Tax Reg No: {taxNo}</div>}
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode; span: number; last?: boolean; mono?: boolean }> = ({ label, children, span, last, mono }) => (
  <div className={`bx p-2 ${last ? '' : 'border-r border-black'}`} style={{ gridColumn: `span ${span} / span ${span}` }}>
    <small>{label}</small>
    <div className={`${mono ? 'font-mono' : ''} font-bold`}>{children}</div>
  </div>
);

const Signatures: React.FC<{ labels: string[] }> = ({ labels }) => (
  <div className="grid gap-6 mt-14 text-[11px]" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}>
    {labels.map((l) => (
      <div key={l} className="border-t border-black pt-1 text-center">{l}</div>
    ))}
  </div>
);

const Stamp: React.FC<{ tpl?: Partial<InvoiceLayoutTpl>; extra?: React.ReactNode }> = ({ tpl, extra }) => (
  <div className={`flex items-center gap-4 mt-6 ${tpl?.stamp_pos === 'left' ? 'justify-start' : 'justify-end'}`}>
    {extra}
    {tpl?.stamp_text && (
      <div className="stp font-bold text-xs px-3 py-1" style={{ color: tpl.stamp_color || '#b3372f', borderColor: tpl.stamp_color || '#b3372f' }}>
        {tpl.stamp_text}
      </div>
    )}
  </div>
);

const VoidMark: React.FC<{ reason?: string }> = ({ reason }) => (
  <div className="stp text-red-700 border-red-700 font-extrabold text-sm px-4 py-1.5 tracking-wider">VOID{reason ? ` · ${reason}` : ''}</div>
);

const docNo = (db: ShipERPDatabase, id: string) => (db.invoices || []).find((i) => i.id === id)?.no || (db.arnotes || []).find((n) => n.id === id)?.no || (db.bills || []).find((b) => b.id === id)?.no || id;

const METHOD: Record<string, string> = { cash: 'Cash', transfer: 'Bank transfer', cheque: 'Cheque' };

/* ------------------------------------------------------------------ receipt voucher */

export const ReceiptVoucherDoc: React.FC<Common & { db: ShipERPDatabase; receipt: Receipt }> = ({ db, receipt: r, brand, tpl }) => {
  const color = tpl?.color || '#1d5c8a';
  const acct = (db.acct || []).find((a) => a.id === r.acct);
  const cheque = r.cheque_id ? (db.cheques || []).find((c) => c.id === r.cheque_id) : undefined;
  const allocated = r.allocations.reduce((s, a) => s + toMinor(a.amount), 0);
  return (
    <A4Sheet>
      <div className="bl inv bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative" style={{ '--ic': color } as React.CSSProperties}>
        <DocHeader brand={brand} title="RECEIPT VOUCHER" customLogo={tpl?.logo} color={color} />
        <Company brand={brand} tpl={tpl} />
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label="Received from" span={6}>{r.party_name}<span className="font-normal text-gray-600"> ({r.party_kind === 'agent' ? 'Agent' : 'Client'})</span></Field>
          <Field label="Receipt No." span={3} mono>{r.no}</Field>
          <Field label="Date" span={3} last>{fmtDate(r.date)}</Field>
        </div>
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label="Amount" span={4} mono>{r.currency} {fromMinor(toMinor(r.amount))}</Field>
          <Field label="Amount in words" span={8} last>{amountInWords(r.amount, r.currency)}</Field>
        </div>
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label="Payment method" span={4}>{METHOD[r.method || ''] || 'Bank / cash'}</Field>
          {cheque ? (
            <>
              <Field label="Cheque no. / bank" span={5} mono>{cheque.cheque_no} · {cheque.bank_name}</Field>
              <Field label="Cheque due date" span={3} last>{fmtDate(cheque.due_date)}</Field>
            </>
          ) : (
            <Field label="Deposited to" span={8} last>{acct ? acct.name : '-'}</Field>
          )}
        </div>
        <table className="w-full border-collapse border border-black mb-3 text-xs">
          <thead>
            <tr style={{ background: color }} className="text-white">
              <th className="border border-black p-2 text-left">Settled document</th>
              <th className="border border-black p-2 text-left w-32">Type</th>
              <th className="border border-black p-2 text-right w-36">Amount</th>
            </tr>
          </thead>
          <tbody>
            {r.allocations.length === 0 && (
              <tr><td colSpan={3} className="border border-black p-2 italic">Payment on account (not yet applied to an invoice)</td></tr>
            )}
            {r.allocations.map((a) => (
              <tr key={a.doc_id}>
                <td className="border border-black p-2 font-mono">{docNo(db, a.doc_id)}</td>
                <td className="border border-black p-2">{a.doc_kind === 'debit_note' ? 'Debit note' : 'Invoice'}</td>
                <td className="border border-black p-2 text-right font-mono">{fromMinor(toMinor(a.amount))}</td>
              </tr>
            ))}
          </tbody>
          {r.allocations.length > 0 && (
            <tfoot className="font-bold">
              <tr className="bg-gray-100">
                <td colSpan={2} className="border border-black p-2 text-right">Total applied</td>
                <td className="border border-black p-2 text-right font-mono">{fromMinor(allocated)}</td>
              </tr>
            </tfoot>
          )}
        </table>
        {r.notes && <div className="text-[11px] mb-3"><strong>Notes:</strong> {r.notes}</div>}
        <Stamp tpl={tpl} extra={r.status === 'void' ? <VoidMark reason={r.void_reason} /> : undefined} />
        <Signatures labels={['Received by (cashier)', 'Accountant', 'Customer signature']} />
      </div>
    </A4Sheet>
  );
};

/* ------------------------------------------------------------------ debit / credit note */

export const ArNoteDoc: React.FC<Common & { db: ShipERPDatabase; note: ArNote }> = ({ db, note: n, brand, tpl }) => {
  const color = tpl?.color || '#1d5c8a';
  const isDebit = n.kind === 'debit';
  const inv = n.invoice_id ? (db.invoices || []).find((i) => i.id === n.invoice_id) : undefined;
  return (
    <A4Sheet>
      <div className="bl inv bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative" style={{ '--ic': color } as React.CSSProperties}>
        <DocHeader brand={brand} title={isDebit ? 'DEBIT NOTE' : 'CREDIT NOTE'} customLogo={tpl?.logo} color={color} />
        <Company brand={brand} tpl={tpl} />
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label={isDebit ? 'Debit to' : 'Credit to'} span={6}>{n.party_name}<span className="font-normal text-gray-600"> ({n.party_kind === 'agent' ? 'Agent' : 'Client'})</span></Field>
          <Field label="Note No." span={3} mono>{n.no}</Field>
          <Field label="Date" span={3} last>{fmtDate(n.date)}</Field>
          <div className="bx p-2 border-t border-black border-r" style={{ gridColumn: 'span 6 / span 6' }}>
            <small>Original invoice</small>
            <div className="font-mono font-bold">{inv ? `${inv.no} (${fmtDate(inv.created_at)})` : '-'}</div>
          </div>
          <div className="bx p-2 border-t border-black" style={{ gridColumn: 'span 6 / span 6' }}>
            <small>Reference</small>
            <div className="font-mono font-bold">{n.ref_id || inv?.ref_id || '-'}</div>
          </div>
        </div>
        <div className="border border-black p-2 mb-3 text-[11px]"><small>Reason</small><div className="font-semibold">{n.reason}</div></div>
        <table className="w-full border-collapse border border-black mb-3 text-xs">
          <thead>
            <tr style={{ background: color }} className="text-white">
              <th className="border border-black p-2 text-left">Description</th>
              <th className="border border-black p-2 text-center w-16">Qty</th>
              <th className="border border-black p-2 text-right w-24">Unit price</th>
              <th className="border border-black p-2 text-right w-28">Amount ({n.currency})</th>
            </tr>
          </thead>
          <tbody>
            {n.lines.map((l, i) => (
              <tr key={i}>
                <td className="border border-black p-2">{l.desc}{n.taxable && l.tx && <span className="text-red-600 font-bold ml-1">*</span>}</td>
                <td className="border border-black p-2 text-center">{l.qty}</td>
                <td className="border border-black p-2 text-right font-mono">{fromMinor(toMinor(l.unit))}</td>
                <td className="border border-black p-2 text-right font-mono">{fromMinor(Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 1)))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="font-bold">
            {n.taxable && (
              <>
                <tr><td colSpan={3} className="border border-black p-1.5 text-right">Subtotal:</td><td className="border border-black p-1.5 text-right font-mono">{n.subtotal}</td></tr>
                <tr><td colSpan={3} className="border border-black p-1.5 text-right">VAT ({n.tax_rate || 14}%) on items (*):</td><td className="border border-black p-1.5 text-right font-mono">{n.tax}</td></tr>
              </>
            )}
            <tr className="bg-gray-100 text-sm">
              <td colSpan={3} className="border border-black p-2 text-right">{isDebit ? 'TOTAL AMOUNT DUE:' : 'TOTAL CREDITED:'}</td>
              <td className="border border-black p-2 text-right font-mono font-black" style={{ color }}>{n.currency} {n.amount}</td>
            </tr>
            {n.currency !== 'EGP' && n.rate && (
              <tr className="text-xs text-gray-700 bg-gray-50">
                <td colSpan={3} className="border border-black p-1 text-right">Equivalent in EGP (Exch. Rate {n.rate}):</td>
                <td className="border border-black p-1 text-right font-mono">EGP {fromMinor(Math.round(toMinor(n.amount) * parseFloat(n.rate)))}</td>
              </tr>
            )}
          </tfoot>
        </table>
        <div className="text-[11px] mb-3"><strong>Amount in words:</strong> {amountInWords(n.amount, n.currency)}</div>
        {isDebit && tpl?.bank && (
          <div className="border border-black p-2 mb-3 bg-gray-50 text-[11px]">
            <div className="font-bold mb-1">Bank Remittance Instructions:</div>
            <div className="whitespace-pre-line font-mono">{tpl.bank}</div>
          </div>
        )}
        <Stamp tpl={tpl} extra={n.status === 'void' ? <VoidMark reason={n.void_reason} /> : undefined} />
        <Signatures labels={['Prepared by', 'Approved by (finance)']} />
      </div>
    </A4Sheet>
  );
};

/* ------------------------------------------------------------------ cheque payment voucher */

const PURPOSE: Record<string, string> = { vendor: 'Vendor payment', withdrawal: 'Cash withdrawal for the line', other: 'Other payment' };

export const ChequeVoucherDoc: React.FC<Common & { db: ShipERPDatabase; cheque: Cheque }> = ({ db, cheque: c, brand, tpl }) => {
  const color = tpl?.color || '#1d5c8a';
  const received = c.kind === 'received';
  const counter = c.counter_acct ? (db.acct || []).find((a) => a.id === c.counter_acct) : undefined;
  const pay = c.payment_id ? (db.billpays || []).find((p) => p.id === c.payment_id) : undefined;
  const rec = c.receipt_id ? (db.receipts || []).find((p) => p.id === c.receipt_id) : undefined;
  const allocs = pay?.allocations || rec?.allocations || [];
  return (
    <A4Sheet>
      <div className="bl inv bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative" style={{ '--ic': color } as React.CSSProperties}>
        <DocHeader brand={brand} title={received ? 'CHEQUE RECEIPT' : 'CHEQUE PAYMENT VOUCHER'} customLogo={tpl?.logo} color={color} />
        <Company brand={brand} tpl={tpl} />
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label={received ? 'Received from' : 'Pay to the order of'} span={6}>{c.payee || c.party_name}</Field>
          <Field label="Voucher No." span={3} mono>{c.no}</Field>
          <Field label="Date" span={3} last>{fmtDate(c.issue_date)}</Field>
        </div>
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label="Cheque No." span={3} mono>{c.cheque_no}</Field>
          <Field label={received ? 'Drawee bank' : 'Drawn on'} span={5}>{c.bank_name}</Field>
          <Field label="Cheque due date" span={4} last>{fmtDate(c.due_date)}</Field>
        </div>
        <div className="grid grid-cols-12 border border-black mb-3">
          <Field label="Amount" span={4} mono>{c.currency} {fromMinor(toMinor(c.amount))}</Field>
          <Field label="Amount in words" span={8} last>{amountInWords(c.amount, c.currency)}</Field>
        </div>
        {!received && (
          <div className="grid grid-cols-12 border border-black mb-3">
            <Field label="Purpose" span={6}>{PURPOSE[c.purpose || 'vendor']}</Field>
            <Field label={c.purpose === 'withdrawal' ? 'Cash received into' : 'Charged to'} span={6} last>{counter ? `${counter.code} ${counter.name}` : c.purpose === 'vendor' || !c.purpose ? 'Accounts payable' : '-'}</Field>
          </div>
        )}
        {allocs.length > 0 && (
          <table className="w-full border-collapse border border-black mb-3 text-xs">
            <thead>
              <tr style={{ background: color }} className="text-white">
                <th className="border border-black p-2 text-left">Settled document</th>
                <th className="border border-black p-2 text-right w-36">Amount</th>
              </tr>
            </thead>
            <tbody>
              {allocs.map((a) => (
                <tr key={a.doc_id}><td className="border border-black p-2 font-mono">{docNo(db, a.doc_id)}</td><td className="border border-black p-2 text-right font-mono">{fromMinor(toMinor(a.amount))}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {c.notes && <div className="text-[11px] mb-3"><strong>Notes:</strong> {c.notes}</div>}
        <Stamp tpl={tpl} extra={c.status === 'cancelled' || c.status === 'bounced' ? <VoidMark reason={c.status.toUpperCase()} /> : undefined} />
        <Signatures labels={received ? ['Received by', 'Accountant'] : ['Prepared by', 'Approved by (finance)', c.purpose === 'withdrawal' ? 'Cash received by' : 'Received by (payee)']} />
      </div>
    </A4Sheet>
  );
};
