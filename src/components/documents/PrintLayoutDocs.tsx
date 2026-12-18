import React from 'react';
import './printLayouts.css';
import type { BillPayment, Receipt, ShipERPDatabase } from '../../types/erp';
import { paymentVm, receiptVm } from '../../utils/vouchers';
import { docBrand } from './docHeaders';
import { renderVoucherHtml, type VoucherPrintInput } from './voucherLayouts';
import { resolveLayouts, type LayoutKey } from '../../utils/printData';
import {
  renderBlHtml,
  renderBookingHtml,
  renderManifestHtml,
  type BlPrintInput,
  type BookingPrintInput,
  type ManifestPrintInput,
} from './printLayouts';

/**
 * Renders a selectable print layout. The HTML comes from printLayouts.ts,
 * where every record value is escaped before it joins the markup.
 */
const Sheets: React.FC<{ html: string; landscape?: boolean }> = ({ html, landscape }) => (
  <div className={`pl-doc${landscape ? ' pl-land' : ''}`}>
    <style>{`@page { size: A4${landscape ? ' landscape' : ''}; margin: 0; }`}</style>
    <div className="pl-pages" dangerouslySetInnerHTML={{ __html: html }} />
  </div>
);

export const layoutsFor = (db?: Pick<ShipERPDatabase, 'print_layouts'> | null) => resolveLayouts(db?.print_layouts);

export const BookingLayoutDoc: React.FC<BookingPrintInput & { layout: LayoutKey }> = ({ layout, ...input }) => (
  <Sheets html={renderBookingHtml(layout, input)} />
);

export const BlLayoutDoc: React.FC<BlPrintInput & { layout: LayoutKey }> = ({ layout, ...input }) => (
  <Sheets html={renderBlHtml(layout, input).html} />
);

export const ManifestLayoutDoc: React.FC<ManifestPrintInput & { layout: LayoutKey }> = ({ layout, ...input }) => (
  <Sheets html={renderManifestHtml(layout, input)} landscape />
);

export const VoucherLayoutDoc: React.FC<VoucherPrintInput & { layout: LayoutKey }> = ({ layout, ...input }) => (
  <Sheets html={renderVoucherHtml(layout, input)} />
);

/** Receipt voucher (client / agent money against invoices) in the layout chosen under Appearance. */
export const receiptPrint = (db: ShipERPDatabase, r: Receipt) => (
  <VoucherLayoutDoc layout={layoutsFor(db).receipt} vm={receiptVm(db, r)} brand={docBrand(db, 'receipt')} />
);

/** Payment voucher (money paid to a vendor against bills) in the layout chosen under Appearance. */
export const paymentPrint = (db: ShipERPDatabase, p: BillPayment) => (
  <VoucherLayoutDoc layout={layoutsFor(db).payment} vm={paymentVm(db, p)} brand={docBrand(db, 'payment')} />
);
