/**
 * Company letterhead per printed document (Admin > Appearance > Document headers).
 * Each document chooses whether the logo prints, its height, and which company details
 * print under the name. The details come from the company print profile, the same one the
 * invoice designer uses.
 */
import type { CompanyBrand, ShipERPDatabase } from '../../types/erp';
import { CompanyPrintProfile, resolveDesignStore } from './invoiceDesign';

export type DocHeaderKey =
  | 'booking' | 'bl' | 'manifest' | 'si' | 'sd' | 'vgm' | 'import'
  | 'receipt' | 'payment' | 'notes' | 'cheque' | 'bill' | 'statement' | 'report';

export interface DocHeaderCfg {
  show_logo: boolean;
  logo_h: number; // px
  fields: string[]; // company field keys, in print order
}

export const DOC_HEADER_DOCS: Array<{ key: DocHeaderKey; name: string; hint: string; group: 'Operations' | 'Finance' }> = [
  { key: 'si', group: 'Operations', name: 'Shipping instruction', hint: 'PDF form sent to the shipper and the filled copy.' },
  { key: 'sd', group: 'Operations', name: 'Shipping declaration', hint: 'PDF form sent to the shipper and the filled copy.' },
  { key: 'booking', group: 'Operations', name: 'Booking confirmation', hint: 'All three booking layouts.' },
  { key: 'bl', group: 'Operations', name: 'Bill of lading', hint: 'All three B/L layouts, drafts, originals and copies.' },
  { key: 'manifest', group: 'Operations', name: 'Cargo manifest', hint: 'All manifest layouts and the dangerous goods manifest.' },
  { key: 'vgm', group: 'Operations', name: 'VGM declaration', hint: 'SOLAS verified gross mass certificate printed from Bookings.' },
  { key: 'import', group: 'Operations', name: 'Import documents', hint: 'Arrival notice, delivery order, gate pass, EIR, D&D statement, deposit vouchers, job sheet.' },
  { key: 'receipt', group: 'Finance', name: 'Receipt voucher', hint: 'All three receipt layouts: money received from clients and agents against invoices.' },
  { key: 'payment', group: 'Finance', name: 'Payment voucher', hint: 'All three payment layouts: money paid to vendors against bills.' },
  { key: 'notes', group: 'Finance', name: 'Debit / credit notes', hint: 'Debit and credit notes to clients and agents.' },
  { key: 'cheque', group: 'Finance', name: 'Cheque vouchers', hint: 'Cheque payment vouchers and cheque receipts.' },
  { key: 'bill', group: 'Finance', name: 'Vendor bill', hint: 'Vendor bill / payable printed from Vendor bills.' },
  { key: 'statement', group: 'Finance', name: 'Statements of account', hint: 'Client, agent and vendor statements.' },
  { key: 'report', group: 'Finance', name: 'Reports and ledgers', hint: 'Financial statements, VAT worksheet, general ledger, bank statement, treasury day book, manifest and vendor reports.' },
];

/** Company details a header can print, with the prefix printed before the value. */
export const HEADER_FIELDS: Array<{ key: string; label: string; get: (c: CompanyPrintProfile) => string }> = [
  { key: 'legal_name', label: 'Legal name', get: (c) => c.legal_name || '' },
  { key: 'tagline', label: 'Tagline', get: (c) => c.tagline || '' },
  { key: 'address', label: 'Address', get: (c) => [c.address, ...[c.city, c.country].filter((x) => x && !(c.address || '').includes(x))].filter(Boolean).join(', ') },
  { key: 'po_box', label: 'P.O. Box', get: (c) => (c.po_box ? `P.O. Box ${c.po_box}` : '') },
  { key: 'phones', label: 'Telephones', get: (c) => (c.phones?.filter(Boolean).length ? `Tel ${c.phones.filter(Boolean).join(' / ')}` : '') },
  { key: 'mobiles', label: 'Mobiles', get: (c) => (c.mobiles?.filter(Boolean).length ? `Mob ${c.mobiles.filter(Boolean).join(' / ')}` : '') },
  { key: 'faxes', label: 'Fax', get: (c) => (c.faxes?.filter(Boolean).length ? `Fax ${c.faxes.filter(Boolean).join(' / ')}` : '') },
  { key: 'emails', label: 'Emails', get: (c) => c.emails?.filter(Boolean).join(' / ') || '' },
  { key: 'website', label: 'Website', get: (c) => c.website || '' },
  { key: 'tax_no', label: 'Tax registration no.', get: (c) => (c.tax_no ? `Tax ID ${c.tax_no}` : '') },
  { key: 'cr_no', label: 'Commercial register no.', get: (c) => (c.cr_no ? `C.R. ${c.cr_no}` : '') },
  { key: 'chamber_no', label: 'Chamber of commerce no.', get: (c) => (c.chamber_no ? `Chamber ${c.chamber_no}` : '') },
  { key: 'customs_code', label: 'Customs / agent code', get: (c) => (c.customs_code ? `Customs code ${c.customs_code}` : '') },
  { key: 'branches', label: 'Branches', get: (c) => (c.branches?.length ? `Branches: ${c.branches.map((b) => b.name).filter(Boolean).join(' · ')}` : '') },
];

export const defaultHeaderCfg = (): DocHeaderCfg => ({
  show_logo: true,
  logo_h: 44,
  fields: ['address', 'phones', 'emails', 'website', 'tax_no'],
});

export const headerCfg = (db: ShipERPDatabase | null | undefined, key: DocHeaderKey): DocHeaderCfg => ({
  ...defaultHeaderCfg(),
  ...(db?.doc_headers?.[key] || {}),
});

/** Header lines grouped for print: phones, mobiles and fax share a line, the rest one each. */
export const headerLines = (company: CompanyPrintProfile, cfg: DocHeaderCfg): string[] => {
  const vals = cfg.fields.map((k) => [k, HEADER_FIELDS.find((f) => f.key === k)?.get(company) || ''] as const).filter(([, v]) => v);
  const out: string[] = [];
  const shared = ['phones', 'mobiles', 'faxes', 'emails', 'website'];
  const sharedRegs = ['tax_no', 'cr_no', 'chamber_no', 'customs_code'];
  for (const group of [null, shared, sharedRegs]) {
    const part = vals.filter(([k]) => (group ? group.includes(k) : !shared.includes(k) && !sharedRegs.includes(k)));
    if (!part.length) continue;
    if (group) out.push(part.map(([, v]) => v).join(' · '));
    else out.push(...part.map(([, v]) => v));
  }
  return out;
};

export type DocBrand = Partial<CompanyBrand> & { lines?: string[] };

/** The brand object the print layouts take, filled from the company print profile and this document's header choice. */
export const docBrand = (db: ShipERPDatabase | null | undefined, key: DocHeaderKey): DocBrand => {
  if (!db) return {};
  const company = resolveDesignStore(db).company!;
  const cfg = headerCfg(db, key);
  return {
    ...db.brand,
    name: company.name || db.brand?.name,
    logo: company.logo || db.brand?.logo,
    logo_h: cfg.logo_h,
    show_doc_logo: cfg.show_logo,
    address: company.address,
    tax_no: company.tax_no,
    phone: company.phones?.[0],
    email: company.emails?.[0],
    lines: headerLines(company, cfg),
  };
};
