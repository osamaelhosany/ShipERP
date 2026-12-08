/**
 * Invoice print designer: the layout model, the data marks catalogue, the company print profile
 * and the ready-made designs offered in Admin > Appearance.
 *
 * A design is a list of blocks placed in millimetres on an A4 sheet (210 x 297). Each block is
 * either free content (text, label, table, line, box) or a data mark (a field of the invoice, the
 * customer, the shipment or the company) that is filled from the real records when printed.
 */
import type { Booking, BillOfLading, Branch, CompanyBrand, Invoice, ShipERPDatabase } from '../../types/erp';
import { fromMinor, toMinor } from '../../utils/calculations';
import { fmtDate } from '../../utils/dates';

export const PAGE_W = 210;
export const PAGE_H = 297;

export type BlockType =
  | 'text' // free text / label; may contain {{marks}}
  | 'field' // one data mark with optional caption
  | 'fields' // several data marks stacked as "Caption: value" rows
  | 'logo'
  | 'items' // invoice lines table
  | 'totals'
  | 'table' // free table, cells may contain {{marks}}
  | 'line'
  | 'box'
  | 'banks'
  | 'branches'
  | 'stamp';

export interface BlockStyle {
  size?: number; // pt
  bold?: boolean;
  italic?: boolean;
  upper?: boolean;
  align?: 'left' | 'center' | 'right';
  color?: string;
  bg?: string;
  border?: number; // px, 0 = none
  borderColor?: string;
  radius?: number; // px
  pad?: number; // mm
  font?: 'sans' | 'serif' | 'mono';
}

export interface DesignBlock {
  id: string;
  type: BlockType;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  field?: string;
  label?: string;
  showLabel?: boolean;
  stacked?: boolean;
  fields?: string[];
  cols?: string[];
  totals?: string[];
  rows?: string[][];
  header?: boolean;
  headerBg?: string;
  headerColor?: string;
  zebra?: boolean;
  grid?: boolean;
  hidden?: boolean;
  locked?: boolean;
  style: BlockStyle;
}

export interface CompanyBranchPrint {
  name: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface CompanyBankPrint {
  bank: string;
  account_name?: string;
  account_no?: string;
  iban?: string;
  swift?: string;
  currency?: string;
}

/** Everything about the company that a design can print, typed in by hand. */
export interface CompanyPrintProfile {
  name: string;
  legal_name?: string;
  tagline?: string;
  logo?: string;
  address?: string;
  city?: string;
  country?: string;
  po_box?: string;
  phones: string[];
  mobiles: string[];
  faxes: string[];
  emails: string[];
  website?: string;
  tax_no?: string;
  cr_no?: string;
  chamber_no?: string;
  customs_code?: string;
  branches: CompanyBranchPrint[];
  banks: CompanyBankPrint[];
  footer?: string;
  terms?: string;
}

export interface InvoiceDesign {
  id: string;
  name: string;
  preset: string;
  accent: string;
  font: 'sans' | 'serif' | 'mono';
  base: number; // base font size, pt
  blocks: DesignBlock[];
  updated_at?: string;
}

export interface InvoiceDesignStore {
  active?: string;
  items: InvoiceDesign[];
  company?: CompanyPrintProfile;
}

/* ---------------------------------------------------------------- data marks */

export interface PrintCtx {
  invoice: Invoice;
  booking?: Booking;
  bl?: BillOfLading;
  branch?: Branch;
  customer?: Record<string, any>;
  company: CompanyPrintProfile;
  ucrNo?: string;
  acidNo?: string;
}

export interface FieldDef {
  key: string;
  label: string;
  group: 'Company' | 'Invoice' | 'Amounts' | 'Customer' | 'Shipment' | 'Cargo' | 'Customs' | 'Printing';
  get: (c: PrintCtx) => string;
}

const join = (a?: string[]) => (a || []).filter(Boolean).join(' / ');
const num = (v: any) => parseFloat(String(v ?? '')) || 0;

const lineAmountMinor = (l: { unit: any; qty: any }) => Math.round(toMinor(l.unit) * (num(l.qty) || 1));

export const invoiceLines = (inv: Invoice) =>
  inv.lines && inv.lines.length
    ? inv.lines
    : [{ item: 'OFR', desc: 'Ocean freight', qty: 1, unit: inv.subtotal || inv.amount, tx: !!inv.taxable }];

const subtotalMinor = (inv: Invoice) =>
  inv.subtotal ? toMinor(inv.subtotal) : invoiceLines(inv).reduce((s, l) => s + lineAmountMinor(l), 0);

const egpTotal = (inv: Invoice) =>
  inv.currency === 'EGP' ? inv.amount : inv.rate ? fromMinor(Math.round(toMinor(inv.amount) * num(inv.rate))) : '';

/* Amount in words (English, two decimals as cents / piastres). */
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words999 = (n: number): string => {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) parts.push(r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? '-' + ONES[r % 10] : ''}`);
  return parts.join(' and ');
};
export const amountInWords = (amount: string | number, currency = ''): string => {
  const minor = toMinor(amount);
  let whole = Math.floor(Math.abs(minor) / 100);
  const cents = Math.abs(minor) % 100;
  if (!whole && !cents) return `${currency} zero only`.trim();
  const scales = ['', 'thousand', 'million', 'billion'];
  const chunks: string[] = [];
  let i = 0;
  while (whole > 0) {
    const c = whole % 1000;
    if (c) chunks.unshift(`${words999(c)}${scales[i] ? ' ' + scales[i] : ''}`);
    whole = Math.floor(whole / 1000);
    i++;
  }
  const minorName = currency === 'EGP' ? 'piastres' : 'cents';
  const txt = `${currency} ${chunks.join(' ') || 'zero'}${cents ? ` and ${cents}/100 ${minorName}` : ''} only`;
  return txt.trim().replace(/^./, (s) => s.toUpperCase());
};

export const FIELDS: FieldDef[] = [
  // Company
  { key: 'company.name', label: 'Company name', group: 'Company', get: (c) => c.company.name },
  { key: 'company.legal_name', label: 'Legal name', group: 'Company', get: (c) => c.company.legal_name || '' },
  { key: 'company.tagline', label: 'Tagline', group: 'Company', get: (c) => c.company.tagline || '' },
  { key: 'company.address', label: 'Address', group: 'Company', get: (c) => c.company.address || '' },
  { key: 'company.city', label: 'City / country', group: 'Company', get: (c) => [c.company.city, c.company.country].filter(Boolean).join(', ') },
  { key: 'company.po_box', label: 'P.O. Box', group: 'Company', get: (c) => c.company.po_box || '' },
  { key: 'company.phones', label: 'Telephones', group: 'Company', get: (c) => join(c.company.phones) },
  { key: 'company.mobiles', label: 'Mobiles', group: 'Company', get: (c) => join(c.company.mobiles) },
  { key: 'company.faxes', label: 'Fax', group: 'Company', get: (c) => join(c.company.faxes) },
  { key: 'company.emails', label: 'Emails', group: 'Company', get: (c) => join(c.company.emails) },
  { key: 'company.website', label: 'Website', group: 'Company', get: (c) => c.company.website || '' },
  { key: 'company.tax_no', label: 'Tax registration no.', group: 'Company', get: (c) => c.company.tax_no || '' },
  { key: 'company.cr_no', label: 'Commercial register no.', group: 'Company', get: (c) => c.company.cr_no || '' },
  { key: 'company.chamber_no', label: 'Chamber of commerce no.', group: 'Company', get: (c) => c.company.chamber_no || '' },
  { key: 'company.customs_code', label: 'Customs / agent code', group: 'Company', get: (c) => c.company.customs_code || '' },
  { key: 'company.footer', label: 'Footer text', group: 'Company', get: (c) => c.company.footer || '' },
  { key: 'company.terms', label: 'Terms and conditions', group: 'Company', get: (c) => c.company.terms || '' },
  // Invoice
  { key: 'invoice.title', label: 'Document title', group: 'Invoice', get: (c) => (c.invoice.doc_title === 'statement' ? 'STATEMENT' : 'TAX INVOICE') },
  { key: 'invoice.no', label: 'Invoice no.', group: 'Invoice', get: (c) => c.invoice.no },
  { key: 'invoice.date', label: 'Invoice date', group: 'Invoice', get: (c) => fmtDate(c.invoice.created_at) },
  {
    key: 'invoice.due_date',
    label: 'Due date',
    group: 'Invoice',
    get: (c) => {
      const d = new Date(c.invoice.created_at || Date.now());
      d.setDate(d.getDate() + (parseInt(c.customer?.credit_days, 10) || 0));
      return fmtDate(d.toISOString());
    },
  },
  { key: 'invoice.terms_days', label: 'Credit terms', group: 'Invoice', get: (c) => (num(c.customer?.credit_days) ? `${c.customer?.credit_days} days` : 'Cash') },
  { key: 'invoice.status', label: 'Status', group: 'Invoice', get: (c) => (c.invoice.status === 'paid' ? 'PAID' : 'UNPAID') },
  { key: 'invoice.currency', label: 'Currency', group: 'Invoice', get: (c) => c.invoice.currency },
  { key: 'invoice.rate', label: 'Exchange rate', group: 'Invoice', get: (c) => c.invoice.rate || '' },
  { key: 'invoice.fee_type', label: 'Fee type', group: 'Invoice', get: (c) => (c.invoice.fee_type || '').toUpperCase() },
  { key: 'invoice.branch', label: 'Issuing branch', group: 'Invoice', get: (c) => (c.branch ? `${c.branch.name} (${c.branch.code})` : '') },
  // Amounts
  { key: 'amount.subtotal', label: 'Subtotal', group: 'Amounts', get: (c) => fromMinor(subtotalMinor(c.invoice)) },
  { key: 'amount.vat_rate', label: 'VAT rate', group: 'Amounts', get: (c) => (c.invoice.taxable ? `${c.invoice.tax_rate || 14}%` : '0%') },
  { key: 'amount.vat', label: 'VAT amount', group: 'Amounts', get: (c) => c.invoice.tax || '0.00' },
  { key: 'amount.total', label: 'Total due', group: 'Amounts', get: (c) => `${c.invoice.currency} ${c.invoice.amount}` },
  { key: 'amount.egp', label: 'Total in EGP', group: 'Amounts', get: (c) => (egpTotal(c.invoice) ? `EGP ${egpTotal(c.invoice)}` : '') },
  { key: 'amount.words', label: 'Total in words', group: 'Amounts', get: (c) => amountInWords(c.invoice.amount, c.invoice.currency) },
  // Customer
  { key: 'customer.name', label: 'Customer name', group: 'Customer', get: (c) => c.invoice.customer },
  { key: 'customer.legal', label: 'Customer legal name', group: 'Customer', get: (c) => c.customer?.legal || '' },
  { key: 'customer.address', label: 'Customer address', group: 'Customer', get: (c) => [c.customer?.address, c.customer?.city, c.customer?.country].filter(Boolean).join(', ') },
  { key: 'customer.tax_no', label: 'Customer tax no.', group: 'Customer', get: (c) => c.customer?.tax_no || '' },
  { key: 'customer.contact', label: 'Contact person', group: 'Customer', get: (c) => c.customer?.contact_person || '' },
  { key: 'customer.phone', label: 'Customer phone', group: 'Customer', get: (c) => c.customer?.phone || '' },
  { key: 'customer.email', label: 'Customer email', group: 'Customer', get: (c) => c.customer?.acc_email || c.customer?.email || '' },
  // Shipment
  { key: 'booking.no', label: 'Booking no.', group: 'Shipment', get: (c) => c.booking?.no || '' },
  { key: 'bl.no', label: 'B/L no.', group: 'Shipment', get: (c) => c.bl?.no || '' },
  { key: 'booking.vessel', label: 'Vessel', group: 'Shipment', get: (c) => c.booking?.vessel || '' },
  { key: 'booking.voyage', label: 'Voyage', group: 'Shipment', get: (c) => c.booking?.voyage_no || '' },
  { key: 'booking.vessel_voyage', label: 'Vessel / voyage', group: 'Shipment', get: (c) => [c.booking?.vessel, c.booking?.voyage_no].filter(Boolean).join(' / ') },
  { key: 'booking.pol', label: 'Port of loading', group: 'Shipment', get: (c) => c.booking?.pol || '' },
  { key: 'booking.pod', label: 'Port of discharge', group: 'Shipment', get: (c) => c.booking?.pod || '' },
  { key: 'booking.final_dest', label: 'Final destination', group: 'Shipment', get: (c) => c.booking?.final_dest || '' },
  { key: 'booking.etd', label: 'ETD', group: 'Shipment', get: (c) => fmtDate(c.booking?.etd_pol) },
  { key: 'booking.eta', label: 'ETA', group: 'Shipment', get: (c) => fmtDate(c.booking?.eta_pod) },
  { key: 'booking.freight_terms', label: 'Freight terms', group: 'Shipment', get: (c) => (c.booking?.freight_terms || '').toUpperCase() },
  { key: 'booking.shipper', label: 'Shipper', group: 'Shipment', get: (c) => c.booking?.shipper_name || c.bl?.shipper || '' },
  { key: 'booking.consignee', label: 'Consignee', group: 'Shipment', get: (c) => c.booking?.consignee || '' },
  { key: 'booking.notify', label: 'Notify party', group: 'Shipment', get: (c) => c.booking?.notify_party || '' },
  { key: 'booking.customer_ref', label: 'Customer reference', group: 'Shipment', get: (c) => c.booking?.customer_ref || '' },
  { key: 'booking.po_no', label: 'PO no.', group: 'Shipment', get: (c) => c.booking?.po_no || '' },
  // Cargo
  { key: 'cargo.mode', label: 'FCL / LCL', group: 'Cargo', get: (c) => (c.booking?.cargo_mode || '').toUpperCase() },
  { key: 'cargo.containers', label: 'Containers', group: 'Cargo', get: (c) => (c.booking ? `${c.booking.qty || 0} x ${c.booking.container_type || ''}`.trim() : '') },
  { key: 'cargo.commodity', label: 'Commodity', group: 'Cargo', get: (c) => c.booking?.cargo_desc || '' },
  { key: 'cargo.hs', label: 'HS code', group: 'Cargo', get: (c) => c.booking?.hs_code || '' },
  { key: 'cargo.gross', label: 'Gross weight (kg)', group: 'Cargo', get: (c) => c.booking?.gross_weight || '' },
  { key: 'cargo.cbm', label: 'Volume (CBM)', group: 'Cargo', get: (c) => (c.booking?.cbm ? String(c.booking.cbm) : '') },
  { key: 'cargo.packages', label: 'Packages', group: 'Cargo', get: (c) => c.booking?.packages || '' },
  // Customs
  { key: 'customs.ucr', label: 'UCR no.', group: 'Customs', get: (c) => c.ucrNo || '' },
  { key: 'customs.acid', label: 'ACID no.', group: 'Customs', get: (c) => c.acidNo || '' },
  // Printing
  { key: 'print.date', label: 'Print date', group: 'Printing', get: () => fmtDate(new Date().toISOString()) },
  { key: 'print.page', label: 'Page number', group: 'Printing', get: () => 'Page 1 of 1' },
];

export const FIELD_MAP: Record<string, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
export const FIELD_GROUPS = Array.from(new Set(FIELDS.map((f) => f.group)));

export const fieldValue = (key: string, ctx: PrintCtx) => {
  const f = FIELD_MAP[key];
  return f ? f.get(ctx) || '' : '';
};

/** Replaces {{mark}} tokens in free text. In marks mode a token shows as [Label]. */
export const fillText = (text: string, ctx: PrintCtx, marks: boolean) =>
  (text || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => (marks ? `[${FIELD_MAP[k]?.label || k}]` : fieldValue(k, ctx)));

/** Items table columns. */
export const ITEM_COLS: Record<string, { label: string; align: 'left' | 'center' | 'right'; w?: string }> = {
  no: { label: '#', align: 'center', w: '7%' },
  item: { label: 'Code', align: 'left', w: '11%' },
  desc: { label: 'Description', align: 'left' },
  qty: { label: 'Qty', align: 'center', w: '8%' },
  unit: { label: 'Unit price', align: 'right', w: '14%' },
  vat: { label: 'VAT', align: 'center', w: '8%' },
  currency: { label: 'Cur.', align: 'center', w: '8%' },
  amount: { label: 'Amount', align: 'right', w: '16%' },
};

export const TOTAL_ROWS: Record<string, string> = {
  subtotal: 'Subtotal',
  vat: 'VAT',
  total: 'Total due',
  egp: 'Equivalent in EGP',
  words: 'Amount in words',
};

export const itemCell = (col: string, l: any, i: number, inv: Invoice) => {
  switch (col) {
    case 'no':
      return String(i + 1);
    case 'item':
      return l.item || '';
    case 'desc':
      return l.desc || '';
    case 'qty':
      return String(l.qty ?? 1);
    case 'unit':
      return fromMinor(toMinor(l.unit));
    case 'vat':
      return inv.taxable && l.tx ? `${inv.tax_rate || 14}%` : '-';
    case 'currency':
      return inv.currency;
    case 'amount':
      return fromMinor(lineAmountMinor(l));
    default:
      return '';
  }
};

export const totalRow = (key: string, inv: Invoice): string => {
  switch (key) {
    case 'subtotal':
      return fromMinor(subtotalMinor(inv));
    case 'vat':
      return inv.taxable ? inv.tax || '0.00' : '';
    case 'total':
      return `${inv.currency} ${inv.amount}`;
    case 'egp':
      return inv.currency !== 'EGP' && egpTotal(inv) ? `EGP ${egpTotal(inv)}` : '';
    case 'words':
      return amountInWords(inv.amount, inv.currency);
    default:
      return '';
  }
};

/* ---------------------------------------------------------------- company profile */

export const defaultCompany = (brand?: Partial<CompanyBrand>, db?: ShipERPDatabase): CompanyPrintProfile => ({
  name: brand?.name || 'ShipERP Lines Ltd.',
  legal_name: brand?.name ? `${brand.name} S.A.E.` : 'ShipERP Lines S.A.E.',
  tagline: brand?.tag || 'Liner & Agency Services',
  logo: brand?.logo || '',
  address: brand?.address || '14 Al-Horeya Avenue, Port of Alexandria',
  city: 'Alexandria',
  country: 'Egypt',
  po_box: '',
  phones: [brand?.phone || '+20 3 480 0000'],
  mobiles: ['+20 100 000 0000'],
  faxes: [],
  emails: [brand?.email || 'finance@shiperp.example'],
  website: 'www.shiperp.example',
  tax_no: brand?.tax_no || db?.tpl?.tax_no || '200-482-192',
  cr_no: '',
  chamber_no: '',
  customs_code: '',
  branches: (db?.branches || []).filter((b) => b.active !== false).map((b) => ({ name: b.name, address: b.city })),
  banks: db?.tpl?.bank
    ? [{ bank: db.tpl.bank.split('-')[0].trim(), iban: (db.tpl.bank.match(/EG\d+/) || [''])[0], currency: 'EGP' }]
    : [{ bank: 'National Bank of Egypt', account_name: brand?.name || 'ShipERP Lines', iban: 'EG380002000100000000019284720', swift: 'NBEGEGCX', currency: 'USD' }],
  footer: 'Thank you for shipping with us.',
  terms: db?.tpl?.notes || 'Payment due within the agreed credit terms. Please quote the invoice number on all remittances.',
});

/* ---------------------------------------------------------------- presets */

let seq = 0;
export const blockId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
const B = (type: BlockType, x: number, y: number, w: number, h: number, rest: Partial<DesignBlock> = {}): DesignBlock => ({
  id: blockId(),
  type,
  x,
  y,
  w,
  h,
  style: {},
  ...rest,
});
const F = (field: string, x: number, y: number, w: number, h: number, style: BlockStyle = {}, rest: Partial<DesignBlock> = {}) =>
  B('field', x, y, w, h, { field, showLabel: true, stacked: true, style, ...rest });

const CUST_FIELDS = ['customer.name', 'customer.address', 'customer.tax_no', 'customer.contact'];
const SHIP_FIELDS = ['booking.no', 'bl.no', 'booking.vessel_voyage', 'booking.pol', 'booking.pod', 'cargo.containers'];
const ALL_COLS = ['no', 'desc', 'qty', 'unit', 'vat', 'amount'];
const ALL_TOTALS = ['subtotal', 'vat', 'total', 'egp'];

export interface PresetDef {
  key: string;
  name: string;
  desc: string;
  accent: string;
  font: InvoiceDesign['font'];
  build: (accent: string) => DesignBlock[];
}

export const PRESETS: PresetDef[] = [
  {
    key: 'classic',
    name: 'Classic boxed',
    desc: 'Logo left, company block right, ruled boxes and a full grid items table. Traditional shipping-line look.',
    accent: '#1d5c8a',
    font: 'sans',
    build: (a) => [
      B('logo', 12, 10, 40, 22),
      B('fields', 120, 10, 78, 26, { fields: ['company.name', 'company.address', 'company.phones', 'company.emails', 'company.tax_no'], showLabel: false, style: { size: 8, align: 'right' } }),
      B('line', 12, 38, 186, 1, { style: { bg: a } }),
      B('text', 12, 41, 186, 9, { text: '{{invoice.title}}', style: { size: 16, bold: true, align: 'center', color: a, upper: true } }),
      B('fields', 12, 52, 110, 30, { fields: CUST_FIELDS, label: 'Bill to', showLabel: true, style: { size: 8.5, border: 1, borderColor: '#000', pad: 2 } }),
      B('fields', 124, 52, 74, 30, { fields: ['invoice.no', 'invoice.date', 'invoice.due_date', 'invoice.currency'], showLabel: true, style: { size: 8.5, border: 1, borderColor: '#000', pad: 2 } }),
      B('fields', 12, 84, 186, 20, { fields: SHIP_FIELDS, showLabel: true, label: 'Shipment', style: { size: 8, border: 1, borderColor: '#000', pad: 2 }, stacked: false }),
      B('items', 12, 107, 186, 90, { cols: ALL_COLS, header: true, headerBg: a, headerColor: '#fff', grid: true, style: { size: 8.5 } }),
      B('totals', 118, 200, 80, 30, { totals: ALL_TOTALS, grid: true, style: { size: 9 } }),
      F('amount.words', 12, 200, 102, 14, { size: 8, italic: true }),
      B('banks', 12, 236, 120, 26, { style: { size: 7.5, border: 1, borderColor: '#000', pad: 2 }, label: 'Bank details' }),
      B('stamp', 150, 236, 48, 26, { text: 'Authorised signature & stamp', style: { size: 8, color: '#b3372f' } }),
      F('company.terms', 12, 266, 186, 12, { size: 7, color: '#555' }, { showLabel: false }),
      B('line', 12, 280, 186, 0.6, { style: { bg: '#000' } }),
      B('text', 12, 282, 186, 6, { text: '{{company.footer}}  |  {{company.website}}', style: { size: 7.5, align: 'center', color: '#444' } }),
    ],
  },
  {
    key: 'banner',
    name: 'Modern banner',
    desc: 'Full-width colour band with the logo and title, cards for customer and shipment, striped items.',
    accent: '#0f6cbd',
    font: 'sans',
    build: (a) => [
      B('box', 0, 0, 210, 40, { style: { bg: a } }),
      B('logo', 12, 8, 36, 24, { style: { bg: '#fff', radius: 6, pad: 1.5 } }),
      F('company.name', 54, 10, 90, 9, { size: 15, bold: true, color: '#fff' }, { showLabel: false }),
      F('company.tagline', 54, 20, 90, 6, { size: 9, color: '#dbeafe' }, { showLabel: false }),
      B('text', 140, 10, 58, 12, { text: '{{invoice.title}}', style: { size: 18, bold: true, color: '#fff', align: 'right', upper: true } }),
      B('text', 140, 24, 58, 8, { text: 'No. {{invoice.no}}', style: { size: 10, color: '#fff', align: 'right', font: 'mono' } }),
      B('fields', 12, 48, 90, 32, { fields: CUST_FIELDS, label: 'Billed to', showLabel: true, style: { size: 8.5, bg: '#f1f5f9', radius: 6, pad: 3 } }),
      B('fields', 108, 48, 90, 32, { fields: ['invoice.date', 'invoice.due_date', 'invoice.terms_days', 'customs.ucr'], label: 'Invoice details', showLabel: true, style: { size: 8.5, bg: '#f1f5f9', radius: 6, pad: 3 } }),
      B('fields', 12, 84, 186, 18, { fields: SHIP_FIELDS, showLabel: true, stacked: false, style: { size: 8, border: 1, borderColor: '#cbd5e1', radius: 6, pad: 2 } }),
      B('items', 12, 106, 186, 92, { cols: ALL_COLS, header: true, headerBg: a, headerColor: '#fff', zebra: true, style: { size: 8.5 } }),
      B('totals', 120, 202, 78, 30, { totals: ALL_TOTALS, style: { size: 9.5 } }),
      F('amount.words', 12, 202, 100, 14, { size: 8, italic: true, color: '#334155' }),
      B('banks', 12, 236, 110, 28, { label: 'Pay to', style: { size: 7.5, bg: '#f1f5f9', radius: 6, pad: 2.5 } }),
      B('stamp', 140, 238, 58, 26, { text: 'For and on behalf of {{company.name}}', style: { size: 7.5, color: a } }),
      B('box', 0, 284, 210, 13, { style: { bg: a } }),
      B('text', 12, 287, 186, 7, { text: '{{company.phones}}   {{company.emails}}   {{company.website}}', style: { size: 8, color: '#fff', align: 'center' } }),
    ],
  },
  {
    key: 'minimal',
    name: 'Minimal clean',
    desc: 'Plenty of white space, thin rules, no boxes. Reads well on screen and in PDF emails.',
    accent: '#111827',
    font: 'sans',
    build: (a) => [
      B('text', 12, 14, 110, 14, { text: 'Invoice', style: { size: 26, color: a } }),
      B('logo', 160, 12, 38, 18),
      B('fields', 12, 34, 90, 22, { fields: ['invoice.no', 'invoice.date', 'invoice.due_date'], showLabel: true, stacked: false, style: { size: 8.5, color: '#374151' } }),
      B('fields', 120, 34, 78, 26, { fields: ['company.name', 'company.address', 'company.phones', 'company.emails'], showLabel: false, style: { size: 8, align: 'right', color: '#374151' } }),
      B('line', 12, 64, 186, 0.3, { style: { bg: '#d1d5db' } }),
      B('fields', 12, 68, 90, 26, { fields: ['customer.name', 'customer.address', 'customer.tax_no'], label: 'Billed to', showLabel: true, style: { size: 8.5 } }),
      B('fields', 108, 68, 90, 26, { fields: ['booking.no', 'booking.vessel_voyage', 'booking.pol', 'booking.pod'], label: 'Shipment', showLabel: true, stacked: false, style: { size: 8 } }),
      B('items', 12, 100, 186, 100, { cols: ['desc', 'qty', 'unit', 'amount'], header: true, headerBg: 'transparent', headerColor: '#6b7280', style: { size: 9 } }),
      B('totals', 118, 204, 80, 28, { totals: ['subtotal', 'vat', 'total'], style: { size: 9.5 } }),
      F('amount.words', 12, 236, 186, 8, { size: 8, italic: true, color: '#6b7280' }, { showLabel: false }),
      B('banks', 12, 250, 120, 22, { style: { size: 7.5, color: '#374151' }, label: 'Payment' }),
      B('line', 12, 278, 186, 0.3, { style: { bg: '#d1d5db' } }),
      B('text', 12, 281, 186, 6, { text: '{{company.footer}}', style: { size: 8, align: 'center', color: '#6b7280' } }),
    ],
  },
  {
    key: 'sidebar',
    name: 'Corporate sidebar',
    desc: 'Coloured left column with the logo, contacts and all branches; the invoice body sits on the right.',
    accent: '#0b3d5c',
    font: 'sans',
    build: (a) => [
      B('box', 0, 0, 58, 297, { style: { bg: a } }),
      B('logo', 8, 10, 42, 24, { style: { bg: '#fff', radius: 4, pad: 1.5 } }),
      F('company.name', 8, 38, 44, 12, { size: 10, bold: true, color: '#fff' }, { showLabel: false }),
      B('fields', 8, 52, 44, 60, { fields: ['company.address', 'company.phones', 'company.mobiles', 'company.emails', 'company.website'], showLabel: true, style: { size: 7, color: '#e2e8f0' } }),
      B('fields', 8, 114, 44, 22, { fields: ['company.tax_no', 'company.cr_no'], showLabel: true, style: { size: 7, color: '#e2e8f0' } }),
      B('branches', 8, 140, 44, 90, { label: 'Our branches', style: { size: 6.8, color: '#e2e8f0' } }),
      B('text', 66, 12, 132, 12, { text: '{{invoice.title}}', style: { size: 20, bold: true, color: a, upper: true } }),
      B('fields', 66, 28, 132, 12, { fields: ['invoice.no', 'invoice.date', 'invoice.due_date'], showLabel: true, stacked: false, style: { size: 8.5 } }),
      B('fields', 66, 44, 64, 30, { fields: CUST_FIELDS, label: 'Bill to', showLabel: true, style: { size: 8, border: 1, borderColor: '#cbd5e1', pad: 2 } }),
      B('fields', 134, 44, 64, 30, { fields: ['booking.no', 'bl.no', 'booking.vessel_voyage', 'booking.pol', 'booking.pod'], label: 'Shipment', showLabel: true, style: { size: 8, border: 1, borderColor: '#cbd5e1', pad: 2 } }),
      B('items', 66, 80, 132, 112, { cols: ['no', 'desc', 'qty', 'unit', 'amount'], header: true, headerBg: a, headerColor: '#fff', zebra: true, style: { size: 8 } }),
      B('totals', 128, 196, 70, 30, { totals: ALL_TOTALS, grid: true, style: { size: 9 } }),
      F('amount.words', 66, 196, 58, 20, { size: 7.5, italic: true }),
      B('banks', 66, 232, 80, 30, { label: 'Bank details', style: { size: 7, pad: 2, border: 1, borderColor: '#cbd5e1' } }),
      B('stamp', 152, 234, 46, 28, { text: 'Stamp & signature', style: { size: 7.5, color: '#b3372f' } }),
      F('company.terms', 66, 268, 132, 16, { size: 6.8, color: '#555' }, { showLabel: false }),
    ],
  },
  {
    key: 'compact',
    name: 'Compact tax invoice',
    desc: 'Dense one-page layout in the Egyptian e-tax style: registration numbers on top, VAT column, EGP equivalent.',
    accent: '#7a2e1b',
    font: 'serif',
    build: (a) => [
      B('logo', 12, 8, 30, 18),
      F('company.legal_name', 46, 8, 100, 7, { size: 12, bold: true }, { showLabel: false }),
      B('fields', 46, 16, 100, 12, { fields: ['company.tax_no', 'company.cr_no', 'company.customs_code'], showLabel: true, stacked: false, style: { size: 7.5 } }),
      B('table', 150, 8, 48, 20, {
        rows: [['Invoice no.', '{{invoice.no}}'], ['Date', '{{invoice.date}}'], ['Currency', '{{invoice.currency}}'], ['Rate', '{{invoice.rate}}']],
        grid: true,
        style: { size: 7.5 },
      }),
      B('box', 12, 30, 186, 9, { style: { bg: a } }),
      B('text', 12, 31.5, 186, 7, { text: 'TAX INVOICE', style: { size: 12, bold: true, color: '#fff', align: 'center' } }),
      B('table', 12, 42, 186, 30, {
        rows: [
          ['Customer', '{{customer.name}}', 'Tax no.', '{{customer.tax_no}}'],
          ['Address', '{{customer.address}}', 'Credit terms', '{{invoice.terms_days}}'],
          ['Booking', '{{booking.no}}', 'B/L', '{{bl.no}}'],
          ['Vessel / voyage', '{{booking.vessel_voyage}}', 'UCR / ACID', '{{customs.ucr}} {{customs.acid}}'],
          ['POL', '{{booking.pol}}', 'POD', '{{booking.pod}}'],
        ],
        grid: true,
        style: { size: 7.5 },
      }),
      B('items', 12, 76, 186, 110, { cols: ['no', 'item', 'desc', 'qty', 'unit', 'vat', 'amount'], header: true, headerBg: '#f3e8e4', headerColor: a, grid: true, style: { size: 7.8 } }),
      B('totals', 118, 190, 80, 34, { totals: ['subtotal', 'vat', 'total', 'egp'], grid: true, style: { size: 8.5 } }),
      F('amount.words', 12, 190, 102, 14, { size: 7.5, bold: true }),
      B('banks', 12, 208, 102, 26, { label: 'Remit to', style: { size: 7, border: 1, borderColor: '#000', pad: 2 } }),
      B('stamp', 118, 230, 80, 28, { text: 'Accountant  |  Finance manager', style: { size: 7.5, color: '#000' } }),
      F('company.terms', 12, 262, 186, 12, { size: 6.8 }, { showLabel: false }),
      B('text', 12, 284, 186, 6, { text: '{{company.address}}  |  Tel {{company.phones}}  |  {{company.emails}}', style: { size: 7, align: 'center' } }),
    ],
  },
];

export const designFromPreset = (key: string, name?: string): InvoiceDesign => {
  const p = PRESETS.find((x) => x.key === key) || PRESETS[0];
  return {
    id: blockId(),
    name: name || p.name,
    preset: p.key,
    accent: p.accent,
    font: p.font,
    base: 9,
    blocks: p.build(p.accent),
    updated_at: new Date().toISOString(),
  };
};

/** Returns the stored designs, seeding the ready-made ones the first time. */
export const resolveDesignStore = (db: ShipERPDatabase): InvoiceDesignStore => {
  const s = db.inv_designs;
  if (s && s.items && s.items.length) return { ...s, company: s.company || defaultCompany(db.brand, db) };
  const items = PRESETS.map((p) => designFromPreset(p.key));
  return { active: items[0].id, items, company: defaultCompany(db.brand, db) };
};

export const activeDesign = (db: ShipERPDatabase): InvoiceDesign | undefined => {
  if (!db.inv_designs?.items?.length) return undefined; // never customised: keep the original invoice print
  const s = db.inv_designs;
  return s.items.find((d) => d.id === s.active) || s.items[0];
};

/** Builds the data context for one invoice from the database. */
export const buildCtx = (db: ShipERPDatabase, invoice: Invoice, ucrNo?: string): PrintCtx => {
  const booking = db.bookings.find((b) => b.id === invoice.booking_id);
  const bl = booking ? db.bls.find((b) => b.booking_id === booking.id) : undefined;
  const branchId = (invoice as any).branch_id || (booking as any)?.branch_id;
  const branch = db.branches.find((b) => b.id === branchId);
  const customer = (db.m.customers || []).find((c: any) => c.name === invoice.customer || c.legal === invoice.customer);
  const acid = bl ? db.acids?.find((a) => a.bl_id === bl.id) : undefined;
  return {
    invoice,
    booking,
    bl,
    branch,
    customer,
    company: resolveDesignStore(db).company!,
    ucrNo,
    acidNo: acid?.acid,
  };
};

/** Sample data for the designer and the Appearance thumbnails when no invoice exists yet. */
export const sampleInvoice: Invoice = {
  id: 'sample',
  no: 'INV-2026-00125',
  booking_id: null,
  customer: 'Mediterranean Agro Exports',
  currency: 'USD',
  amount: '3492.80',
  status: 'unpaid',
  rate: '48.250000',
  taxable: true,
  tax_rate: 14,
  subtotal: '3420.00',
  tax: '72.80',
  lines: [
    { item: 'OFR', desc: 'Ocean freight 2 x 40HC Alexandria to Genoa', qty: 2, unit: '1450.00', tx: false },
    { item: 'THC', desc: 'Terminal handling charges at origin', qty: 2, unit: '180.00', tx: true },
    { item: 'BLF', desc: 'Bill of lading fee', qty: 1, unit: '75.00', tx: true },
    { item: 'SEAL', desc: 'Seal fee', qty: 2, unit: '17.50', tx: true },
    { item: 'ISPS', desc: 'ISPS surcharge', qty: 2, unit: '25.00', tx: true },
  ],
  created_at: '2026-12-08T10:00:00Z',
} as any;

export const sampleBooking: Booking = {
  id: 'sample-bkg',
  no: 'BKG-ALY-2026-0418',
  service: 'liner',
  status: 'confirmed',
  customer: 'Mediterranean Agro Exports',
  consignee: 'Genova Fresh Imports S.r.l.',
  shipper_name: 'Mediterranean Agro Exports',
  freight_terms: 'prepaid',
  customer_ref: 'MAE-PO-7781',
  pol: 'EGALY Alexandria',
  pod: 'ITGOA Genoa',
  vessel: 'MV Nile Star',
  voyage_no: '026W',
  etd_pol: '2026-12-12',
  eta_pod: '2026-12-19',
  cargo_mode: 'fcl',
  container_type: '40HC',
  qty: 2,
  cbm: 136,
  days: 0,
  cargo_desc: 'Fresh oranges',
  hs_code: '080510',
  gross_weight: '52400',
  packages: '4,800 cartons',
} as any;

export const sampleCtx = (db: ShipERPDatabase): PrintCtx => {
  const real = db.invoices.find((i) => i.booking_id && i.lines?.length);
  if (real) return buildCtx(db, real);
  return {
    invoice: sampleInvoice,
    booking: sampleBooking,
    bl: { no: 'SHPALY260418' } as any,
    branch: db.branches[0],
    customer: (db.m.customers || [])[0] || { legal: 'Mediterranean Agro Exports S.A.E.', tax_no: 'EG492817291', city: 'Alexandria', country: 'Egypt', credit_days: '30' },
    company: resolveDesignStore(db).company!,
    ucrNo: 'EG-UCR-2026-000918',
    acidNo: '4019837201234567890',
  };
};
