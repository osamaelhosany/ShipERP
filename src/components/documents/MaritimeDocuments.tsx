import React from 'react';
import {
  BillOfLading,
  Booking,
  Invoice,
  CompanyBrand,
  InvoiceLayoutTpl,
  Branch,
  AcidRecord,
} from '../../types/erp';
import { fromMinor, toMinor } from '../../utils/calculations';
import { fmtDate, fmtDateOr } from '../../utils/dates';
import { A4Sheet } from './A4Sheet';

interface DocHeaderProps {
  brand?: Partial<CompanyBrand> & { lines?: string[] };
  title: string;
  customLogo?: string;
  color?: string;
}

export const DocHeader: React.FC<DocHeaderProps> = ({ brand, title, customLogo, color = '#1d5c8a' }) => {
  const logo = customLogo || brand?.logo;
  return (
    <div className="hd flex justify-between items-end border-b-2 border-black pb-2 mb-3">
      <div className="flex items-center gap-3">
        {logo && brand?.show_doc_logo !== false ? (
          <img
            src={logo}
            alt={brand?.name || 'ShipERP'}
            style={{ maxHeight: brand?.logo_h ? `${brand.logo_h}px` : '50px' }}
            className="max-w-[200px] object-contain"
          />
        ) : (
          <span className="lg font-black text-2xl tracking-tighter" style={{ color }}>
            {brand?.name || 'ShipERP LINES'}
          </span>
        )}
        {brand?.lines && (
          <div className="text-[9px] leading-tight text-gray-700">
            {logo && brand.show_doc_logo !== false && <div className="font-bold text-[11px] text-black">{brand.name}</div>}
            {brand.lines.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        )}
      </div>
      <div className="tt text-right font-black text-lg tracking-tight leading-tight uppercase">
        {title}
      </div>
    </div>
  );
};

export const BillOfLadingDoc: React.FC<{
  bl: BillOfLading;
  brand?: Partial<CompanyBrand>;
  branch?: Branch;
  ucrNo?: string;
  mode?: 'copy' | 'normal';
  copyNumber?: number | string;
  acids?: AcidRecord[];
}> = ({ bl, brand, branch, ucrNo, mode, copyNumber, acids = [] }) => {
  const isDraft = mode !== 'copy' && (bl.status === 'draft' || bl.status === 'approved');
  const isWaybill = bl.bl_type === 'seaway_bill';

  let watermark = 'ORIGINAL';
  if (mode === 'copy') {
    watermark = `COPY ${copyNumber ? 'No. ' + copyNumber : ''}\nNON NEGOTIABLE`;
  } else if (isDraft) {
    watermark = bl.doc_kind === 'proforma' ? 'PROFORMA' : 'DRAFT';
  } else if (bl.bl_type === 'telex_release') {
    watermark = 'TELEX RELEASE';
  } else if (isWaybill) {
    watermark = 'SEA WAYBILL';
  }

  const title = (isWaybill ? 'NON-NEGOTIABLE SEA WAYBILL' : 'BILL OF LADING') +
    (isDraft ? (bl.doc_kind === 'proforma' ? ' (PROFORMA)' : ' (DRAFT)') : '');

  const labelNumber = isWaybill ? 'Waybill no.' : 'B/L no.';
  const polClean = bl.pol.replace(/^[A-Z]{5}\s+/, '');
  const podClean = bl.pod.replace(/^[A-Z]{5}\s+/, '');
  const originalsCount = bl.originals || (bl.bl_type === 'original' ? '3 (three)' : '0');

  const matchingAcid = acids.find((a) => a.bl_id === bl.id) || null;
  const acidNumber = bl.acid_no || matchingAcid?.acid || '';
  const importerTax = bl.importer_tax || matchingAcid?.importer_tax || '';
  const exporterVat = bl.exporter_vat || matchingAcid?.exporter_vat || '';
  const exporterCc = bl.exporter_cc || matchingAcid?.exporter_cc || '';

  return (
    <div className="bl max-w-[850px] mx-auto bg-white text-black p-6 border-2 border-black font-serif text-[11px] leading-snug relative shadow-lg">
      {/* Watermark */}
      <div className="wm whitespace-pre-line leading-none">
        {watermark}
      </div>

      <DocHeader brand={brand} title={title} />

      {/* Top Parties grid */}
      <div className="two grid grid-cols-12 border-b border-black">
        <div className="col-span-7 border-r border-black">
          <div className="bx min-h-[55px] p-1.5 border-b border-black">
            <small>Shipper</small>
            <div className="font-semibold whitespace-pre-line">{bl.shipper}</div>
          </div>
          <div className="bx min-h-[55px] p-1.5 border-b border-black">
            <small>Consignee</small>
            <div className="font-semibold whitespace-pre-line">{bl.consignee}</div>
          </div>
          <div className="bx min-h-[50px] p-1.5">
            <small>Notify Party (It is agreed that no responsibility shall attach to the carrier or its agents for failure to notify the consignee)</small>
            <div className="whitespace-pre-line">{bl.notify || bl.consignee}</div>
          </div>
        </div>

        <div className="col-span-5">
          <div className="bx p-1.5 border-b border-black">
            <small>Booking no.</small>
            <div className="font-mono font-bold">{bl.booking_no || '-'}</div>
          </div>
          <div className="bx p-1.5 border-b border-black">
            <small>UCR (Unique Consignment Ref)</small>
            <div className="font-mono">{ucrNo || '-'}</div>
          </div>
          <div className="bx p-1.5 border-b border-black">
            <small>{labelNumber}</small>
            <div className="font-mono font-bold text-sm">{bl.no}</div>
          </div>
          <div className="bx p-1.5 border-b border-black">
            <small>Export references</small>
            <div>{bl.export_refs || '-'}</div>
          </div>
          <div className="bx p-1.5 border-b border-black">
            <small>Forwarding agent references</small>
            <div>{bl.fwd_refs || '-'}</div>
          </div>
          <div className="bx p-1.5">
            <small>Point and country of origin</small>
            <div>{bl.origin || 'Egypt'}</div>
          </div>
        </div>
      </div>

      {/* Vessel & Routing */}
      <div className="g12 grid grid-cols-12 border-b border-black">
        <div className="col-span-4 bx p-1.5 border-r border-black">
          <small>Pre-carried by</small>
          <div>{bl.precarried || '-'}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-r border-black">
          <small>Place of receipt</small>
          <div>{bl.place_receipt || polClean}</div>
        </div>
        <div className="col-span-4 bx p-1.5">
          <small>Onward inland routing</small>
          <div>{bl.onward || '-'}</div>
        </div>

        <div className="col-span-4 bx p-1.5 border-r border-t border-black">
          <small>Ocean Vessel / Voyage no.</small>
          <div className="font-bold">{bl.vessel} / {bl.voyage_no}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-r border-t border-black">
          <small>Port of loading (POL)</small>
          <div className="font-bold">{polClean}</div>
        </div>
        <div className="col-span-4 bx p-1.5 border-t border-black">
          <small>Place of delivery</small>
          <div>{bl.place_delivery || podClean}</div>
        </div>

        <div className="col-span-6 bx p-1.5 border-r border-t border-black">
          <small>Port of discharge (POD)</small>
          <div className="font-bold">{podClean}</div>
        </div>
        <div className="col-span-6 bx p-1.5 border-t border-black">
          <small>Delivery status</small>
          <div>{bl.delivery_status || 'Free Out FCL (CY/CY)'}</div>
        </div>
      </div>

      {/* Merchant banner */}
      <div className="ct text-center font-bold uppercase py-1 border-b border-black bg-gray-100 text-[10px] tracking-wider">
        PARTICULARS FURNISHED BY MERCHANT
      </div>

      {/* Cargo Particulars */}
      <div className="g12 grid grid-cols-12 min-h-[170px] border-b border-black">
        <div className="col-span-3 bx p-1.5 border-r border-black font-mono text-[10px] whitespace-pre-line">
          <small>Marks and nos. / container nos.</small>
          {bl.marks && <div>{bl.marks}</div>}
          <div className="font-bold">{bl.container_no || '-'} {bl.container_type || ''}</div>
          <div>SEAL NO: {bl.seal_no || '-'}</div>
          {bl.tare_weight && <div>TARE: {bl.tare_weight} KGS</div>}
        </div>

        <div className="col-span-2 bx p-1.5 border-r border-black">
          <small>No. of pkgs</small>
          <div className="font-semibold">{bl.packages || '1 CTNR'}</div>
        </div>

        <div className="col-span-5 bx p-1.5 border-r border-black text-[10.5px]">
          <small>Description of packages and goods</small>
          {bl.dg === 'yes' && (
            <div className="font-bold text-red-700 mb-1">
              *** DANGEROUS GOODS - IMO CLASS {bl.imo_class || ''}, UN {bl.un_no || ''}, PG {bl.packing_group || ''} ***
              {bl.psn && <div>PSN: {bl.psn}</div>}
            </div>
          )}
          <div className="font-semibold uppercase tracking-tight mb-1">
            SHIPPER&apos;S STOW, LOAD, COUNT AND SEAL
          </div>
          <div className="whitespace-pre-line font-bold mb-2">{bl.cargo}</div>
          {bl.hs_code && <div>HS CODE: {bl.hs_code}</div>}
          {acidNumber && (
            <div className="mt-1 font-mono text-[10px] bg-yellow-50 p-1 border border-yellow-300">
              <div>ACID NUMBER: <strong>{acidNumber}</strong></div>
              {importerTax && <div>IMPORTER TAXATION NO: {importerTax}</div>}
              {exporterVat && <div>EXPORTER VAT NO: {exporterVat}</div>}
              {exporterCc && <div>EXPORTER COUNTRY CODE: {exporterCc}</div>}
            </div>
          )}
        </div>

        <div className="col-span-2 bx p-1.5 text-[10px]">
          <small>Gross weight / CBM</small>
          <div className="font-bold">{bl.gross_weight || '-'} KGS</div>
          <div>{bl.cbm || '-'} CBM</div>
          <div className="mt-2 text-[9px] uppercase font-bold text-gray-700">
            FREIGHT {(bl.freight_terms || 'PREPAID').toUpperCase()}
          </div>
          <div className="mt-2 text-[9px]">
            <div>SHIPPED ON BOARD</div>
            <div className="font-mono font-semibold">{fmtDateOr(bl.on_board_date)}</div>
          </div>
        </div>
      </div>

      {/* Declared Value & Charges */}
      <div className="g12 grid grid-cols-12 border-b border-black">
        <div className="col-span-6 bx p-1.5 border-r border-black">
          <small>Declared value $ (subject to extra ad valorem freight as per tariff)</small>
          <div>{bl.declared_value || 'None declared'}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Place and date of issue</small>
          <div>{branch?.city || 'Alexandria'}, {fmtDate(bl.created_at)}</div>
        </div>
        <div className="col-span-3 bx p-1.5">
          <small>Shipped on board date</small>
          <div className="font-bold">{fmtDateOr(bl.on_board_date)}</div>
        </div>
      </div>

      <div className="g12 grid grid-cols-12 border-b border-black">
        <div className="col-span-6 bx p-1.5 border-r border-black">
          <small>Freight charges (Item / Rated as / Rate)</small>
          <div>{bl.charges || 'AS ARRANGED'}</div>
        </div>
        <div className="col-span-3 bx p-1.5 border-r border-black">
          <small>Prepaid</small>
          <div>{bl.prepaid || (bl.freight_terms === 'prepaid' ? 'PREPAID' : '-')}</div>
        </div>
        <div className="col-span-3 bx p-1.5">
          <small>Collect</small>
          <div>{bl.collect || (bl.freight_terms === 'collect' ? 'COLLECT' : '-')}</div>
        </div>
      </div>

      {/* Signature & Issuance */}
      <div className="g12 grid grid-cols-12 border-b border-black">
        <div className="col-span-4 bx p-1.5 border-r border-black">
          <small>Number of original {isWaybill ? 'sea waybills' : 'bills of lading'}</small>
          <div className="font-bold">{originalsCount}</div>
        </div>
        <div className="col-span-2 bx p-1.5 border-r border-black">
          <small>{labelNumber}</small>
          <div className="font-mono font-bold">{bl.no}</div>
        </div>
        <div className="col-span-6 bx p-1.5 min-h-[55px]">
          <small>Issued by / As agent for the carrier</small>
          <div className="font-bold">{branch?.name || brand?.name || 'ShipERP Lines Ltd.'}</div>
          <div className="mt-2 border-t border-dotted border-gray-400 pt-1 text-[9px] text-gray-500">
            By authorized signature: ___________________________
          </div>
        </div>
      </div>

      <p className="fn text-[9px] text-gray-600 my-2">
        Received by the carrier from the merchant in apparent good order and condition, unless otherwise noted herein,
        the containers or goods described above, for carriage subject to all terms and conditions of the ShipERP Standard Bill of Lading.
        {isDraft && (
          <span className="font-bold text-black block mt-0.5">
            {bl.doc_kind === 'proforma' ? 'PROFORMA' : 'DRAFT'} for client confirmation. Not valid for release of cargo.
            {bl.confirmed_by ? ` Confirmed by ${bl.confirmed_by} on ${fmtDate(bl.confirmed_on)}.` : ''}
          </span>
        )}
      </p>

      {/* Attached list / Page 2 */}
      <div className="pb mt-6 pt-4 border-t-2 border-dashed border-gray-400">
        <div className="flex justify-between items-center mb-2">
          <h3 className="font-bold text-sm tracking-tight m-0 uppercase">
            ATTACHED LIST (CONTAINER & CARGO PARTICULARS - PAGE 1)
          </h3>
          <span className="font-mono text-xs">{bl.no}</span>
        </div>

        <div className="g12 grid grid-cols-12 border border-black">
          <div className="col-span-4 bx p-1.5 border-r border-b border-black">
            <small>{labelNumber}</small>
            <div className="font-mono font-bold">{bl.no}</div>
          </div>
          <div className="col-span-4 bx p-1.5 border-r border-b border-black">
            <small>Carried by</small>
            <div>{bl.vessel}</div>
          </div>
          <div className="col-span-4 bx p-1.5 border-b border-black">
            <small>Voyage</small>
            <div>{bl.voyage_no}</div>
          </div>

          <div className="col-span-3 bx p-1.5 border-r border-b border-black">
            <small>POR</small>
            <div>{bl.place_receipt || polClean}</div>
          </div>
          <div className="col-span-3 bx p-1.5 border-r border-b border-black">
            <small>POL</small>
            <div>{polClean}</div>
          </div>
          <div className="col-span-3 bx p-1.5 border-r border-b border-black">
            <small>POD</small>
            <div>{podClean}</div>
          </div>
          <div className="col-span-3 bx p-1.5 border-b border-black">
            <small>DEL</small>
            <div>{bl.place_delivery || podClean}</div>
          </div>

          <div className="col-span-4 bx p-1.5 border-r border-b border-black font-mono text-[10px]">
            <small>Container particulars</small>
            <div className="font-bold">{bl.container_no || '-'} {bl.container_type || ''}</div>
            <div>SEAL NO: {bl.seal_no || '-'}</div>
            <div>TARE: {bl.tare_weight || '-'} KGS</div>
          </div>
          <div className="col-span-5 bx p-1.5 border-r border-b border-black">
            <small>Packages and Goods</small>
            <div className="font-bold">{bl.packages || '-'}</div>
            <div>{bl.cargo}</div>
            {bl.hs_code && <div>HS CODE: {bl.hs_code}</div>}
            {acidNumber && <div>ACID: {acidNumber}</div>}
          </div>
          <div className="col-span-3 bx p-1.5 border-b border-black text-[10px]">
            <small>Weights & volume</small>
            <div>NW: {bl.net_weight || '-'} KGS</div>
            <div>GW: {bl.gross_weight || '-'} KGS</div>
            <div>VOL: {bl.cbm || '-'} CBM</div>
          </div>

          <div className="col-span-12 bx p-1.5 font-bold flex justify-between">
            <span>TOTAL: {bl.packages || '1 CONTAINER'}</span>
            <span>GROSS WEIGHT: {bl.gross_weight || '-'} KGS</span>
            <span>MEASUREMENT: {bl.cbm || '-'} CBM</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const InvoiceDoc: React.FC<{
  invoice: Invoice;
  booking?: Booking;
  brand?: Partial<CompanyBrand>;
  tpl?: Partial<InvoiceLayoutTpl>;
  ucrNo?: string;
}> = ({ invoice, booking, brand, tpl, ucrNo }) => {
  const tColor = tpl?.color || '#1d5c8a';
  const companyName = tpl?.company || brand?.name || 'ShipERP Lines Ltd.';
  const address = tpl?.address || brand?.address || 'Alexandria, Egypt';
  const taxNo = tpl?.tax_no || brand?.tax_no || '';
  const lines = invoice.lines || [
    {
      desc: `Ocean Freight ${booking?.no || ''}`,
      qty: 1,
      unit: invoice.amount,
      tx: invoice.taxable,
    },
  ];

  const isStatement = invoice.doc_title === 'statement';
  const colQty = tpl?.cols?.qty !== false;
  const colUnit = tpl?.cols?.unit !== false;
  const subtotal = lines.reduce(
    (s, l) => s + Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 1)),
    0
  );

  return (
    <A4Sheet>
    <div
      className="bl inv bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative"
      style={{ '--ic': tColor } as any}
    >
      <DocHeader brand={brand} title={isStatement ? 'STATEMENT' : tpl?.title || 'TAX INVOICE'} color={tColor} />

      <div className="mb-3 text-[11px] leading-tight">
        <div className="font-bold">{companyName}</div>
        <div className="text-gray-700 whitespace-pre-line">{address}</div>
        {taxNo && <div className="text-gray-700">Tax Reg No: {taxNo}</div>}
      </div>

      <div className="g12 grid grid-cols-12 border border-black mb-3">
        <div className="col-span-6 bx p-2 border-r border-black">
          <small>Bill To Customer</small>
          <div className="font-bold text-sm">{invoice.customer}</div>
        </div>
        <div className="col-span-3 bx p-2 border-r border-black">
          <small>{isStatement ? 'Statement No.' : 'Invoice No.'}</small>
          <div className="font-mono font-bold">{invoice.no}</div>
        </div>
        <div className="col-span-3 bx p-2">
          <small>Date</small>
          <div>{fmtDate(invoice.created_at)}</div>
        </div>

        <div className="col-span-12 bx p-2 border-t border-black">
          <small>Booking / Consignment Reference</small>
          <div className="font-mono text-xs">
            {booking ? `${booking.no} (${booking.pol} to ${booking.pod})` : '-'}
            {ucrNo && ` | UCR: ${ucrNo}`}
            {invoice.fee_type && ` | Fee Type: ${invoice.fee_type.toUpperCase()}`}
          </div>
        </div>
      </div>

      {/* Items Table */}
      <table className="w-full border-collapse border border-black mb-3 text-xs">
        <thead>
          <tr style={{ background: tColor }} className="text-white">
            <th className="border border-black p-2 text-left">Description</th>
            {colQty && <th className="border border-black p-2 text-center w-16">Qty</th>}
            {colUnit && <th className="border border-black p-2 text-right w-24">Unit Price</th>}
            <th className="border border-black p-2 text-right w-28">Amount ({invoice.currency})</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const lineAmt = Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 1));
            return (
              <tr key={i} className="hover:bg-gray-50 border-b border-black">
                <td className="border border-black p-2">
                  {l.desc}
                  {invoice.taxable && l.tx && <span className="text-red-600 font-bold ml-1">*</span>}
                </td>
                {colQty && <td className="border border-black p-2 text-center">{l.qty}</td>}
                {colUnit && <td className="border border-black p-2 text-right font-mono">{fromMinor(toMinor(l.unit))}</td>}
                <td className="border border-black p-2 text-right font-mono font-semibold">
                  {fromMinor(lineAmt)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="font-bold">
          {invoice.taxable && tpl?.show_tax !== false && (
            <>
              <tr>
                <td colSpan={1 + (colQty ? 1 : 0) + (colUnit ? 1 : 0)} className="border border-black p-1.5 text-right">
                  Subtotal:
                </td>
                <td className="border border-black p-1.5 text-right font-mono">
                  {fromMinor(subtotal)}
                </td>
              </tr>
              <tr>
                <td colSpan={1 + (colQty ? 1 : 0) + (colUnit ? 1 : 0)} className="border border-black p-1.5 text-right">
                  VAT Tax ({invoice.tax_rate || 14}%) on items (*):
                </td>
                <td className="border border-black p-1.5 text-right font-mono">
                  {invoice.tax || '0.00'}
                </td>
              </tr>
            </>
          )}
          <tr className="bg-gray-100 text-sm">
            <td colSpan={1 + (colQty ? 1 : 0) + (colUnit ? 1 : 0)} className="border border-black p-2 text-right">
              TOTAL AMOUNT DUE:
            </td>
            <td className="border border-black p-2 text-right font-mono font-black" style={{ color: tColor }}>
              {invoice.currency} {invoice.amount}
            </td>
          </tr>
          {invoice.rate && invoice.currency !== 'EGP' && tpl?.show_egp !== false && (
            <tr className="text-xs text-gray-700 bg-gray-50">
              <td colSpan={1 + (colQty ? 1 : 0) + (colUnit ? 1 : 0)} className="border border-black p-1 text-right">
                Equivalent in EGP (Exch. Rate {invoice.rate}):
              </td>
              <td className="border border-black p-1 text-right font-mono">
                EGP {fromMinor(Math.round(toMinor(invoice.amount) * parseFloat(invoice.rate)))}
              </td>
            </tr>
          )}
        </tfoot>
      </table>

      {/* Bank details & Notes */}
      {tpl?.bank && (
        <div className="border border-black p-2 mb-3 bg-gray-50 text-[11px]">
          <div className="font-bold mb-1">Bank Remittance Instructions:</div>
          <div className="whitespace-pre-line font-mono">{tpl.bank}</div>
        </div>
      )}

      {tpl?.notes && (
        <div className="text-[10px] text-gray-600 mb-4">
          <strong>Terms & Conditions:</strong> {tpl.notes}
        </div>
      )}

      {/* Stamp & Paid Badge */}
      <div className={`flex items-center gap-4 mt-6 ${tpl?.stamp_pos === 'left' ? 'justify-start' : 'justify-end'}`}>
        {invoice.status === 'paid' && tpl?.paid_stamp !== false && (
          <div className="stp text-emerald-700 border-emerald-700 font-extrabold text-sm px-4 py-1.5 tracking-wider">
            PAID IN FULL
          </div>
        )}
        {tpl?.stamp_text && (
          <div
            className="stp font-bold text-xs px-3 py-1"
            style={{ color: tpl.stamp_color || '#b3372f', borderColor: tpl.stamp_color || '#b3372f' }}
          >
            {tpl.stamp_text}
          </div>
        )}
      </div>
    </div>
    </A4Sheet>
  );
};
