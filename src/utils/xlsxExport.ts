/**
 * Minimal Excel (.xlsx) writer on JSZip: inline strings, numbers with 2 decimals, bold rows,
 * column widths and several sheets. Enough for invoice exports without a spreadsheet library.
 */
import JSZip from 'jszip';
import type { Invoice, ShipERPDatabase } from '../types/erp';
import { buildCtx, fieldValue, invoiceLines, itemCell, totalRow } from '../components/documents/invoiceDesign';
import { fromMinor, toMinor } from './calculations';

export type XCell = string | number | null | undefined | { v: string | number; bold?: boolean; money?: boolean };
export interface XSheet {
  name: string;
  rows: XCell[][];
  widths?: number[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i: number) => {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

// style ids: 0 normal, 1 bold, 2 money, 3 bold money
const cellXml = (c: XCell, ref: string) => {
  if (c === null || c === undefined || c === '') return '';
  const o = typeof c === 'object' ? c : { v: c };
  const s = (o.bold ? 1 : 0) + (o.money ? 2 : 0);
  if (typeof o.v === 'number' && isFinite(o.v)) return `<c r="${ref}" s="${s}"><v>${o.v}</v></c>`;
  return `<c r="${ref}" s="${s & 1}" t="inlineStr"><is><t xml:space="preserve">${esc(String(o.v))}</t></is></c>`;
};

const sheetXml = (sh: XSheet) => {
  const cols = sh.widths?.length ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const rows = sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => cellXml(c, `${colName(ci)}${ri + 1}`)).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`;
};

export const buildXlsx = async (sheets: XSheet[]): Promise<Blob> => {
  const z = new JSZip();
  z.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`
  );
  z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
      .map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`
  );
  z.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
  );
  z.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" numFmtId="4" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  );
  sheets.forEach((s, i) => z.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)));
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

export const downloadBlob = (blob: Blob, filename: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const n = (v: any) => toMinor(v) / 100;
const B = (v: string | number) => ({ v, bold: true });
const M = (v: any, bold = false) => ({ v: n(v), money: true, bold });

/** One invoice as a workbook: header, customer, shipment, charge lines and totals. */
export const invoiceSheet = (db: ShipERPDatabase, inv: Invoice, ucrNo?: string): XSheet => {
  const ctx = buildCtx(db, inv, ucrNo);
  const f = (k: string) => fieldValue(k, ctx);
  const lines = invoiceLines(inv);
  const rows: XCell[][] = [
    [B(f('company.name'))],
    [f('company.address')],
    [f('company.tax_no') ? `Tax reg. no. ${f('company.tax_no')}` : ''],
    [],
    [B(f('invoice.title'))],
    ['Invoice no.', inv.no, '', 'Customer', inv.customer],
    ['Invoice date', f('invoice.date'), '', 'Customer tax no.', f('customer.tax_no')],
    ['Due date', f('invoice.due_date'), '', 'Address', f('customer.address')],
    ['Currency', inv.currency, '', 'Status', f('invoice.status')],
    ['Exchange rate', inv.rate ? parseFloat(inv.rate) : '', '', 'UCR', ucrNo || ''],
    [],
    ['Booking no.', f('booking.no'), '', 'B/L no.', f('bl.no')],
    ['Vessel / voyage', f('booking.vessel_voyage'), '', 'Containers', f('cargo.containers')],
    ['Port of loading', f('booking.pol'), '', 'Port of discharge', f('booking.pod')],
    [],
    [B('#'), B('Code'), B('Description'), B('Qty'), B('Unit price'), B('VAT'), B(`Amount (${inv.currency})`)],
    ...lines.map((l, i) => [i + 1, l.item || '', l.desc, parseFloat(String(l.qty)) || 1, M(l.unit), itemCell('vat', l, i, inv), M(itemCell('amount', l, i, inv))]),
    [],
    ['', '', '', '', '', B('Subtotal'), M(totalRow('subtotal', inv))],
  ];
  if (inv.taxable) rows.push(['', '', '', '', '', B(`VAT ${inv.tax_rate || 14}%`), M(inv.tax || 0)]);
  rows.push(['', '', '', '', '', B('Total due'), M(inv.amount, true)]);
  if (inv.currency !== 'EGP' && inv.rate) rows.push(['', '', '', '', '', B('Equivalent in EGP'), M(fromMinor(Math.round(toMinor(inv.amount) * parseFloat(inv.rate))))]);
  rows.push([], ['Amount in words', f('amount.words')]);
  return { name: inv.no, rows, widths: [16, 22, 46, 18, 14, 18, 18] };
};

export const exportInvoiceXlsx = async (db: ShipERPDatabase, inv: Invoice, ucrNo?: string) =>
  downloadBlob(await buildXlsx([invoiceSheet(db, inv, ucrNo)]), `${inv.no}.xlsx`);

/** The invoice register plus every charge line, for the invoices shown in the list. */
export const exportInvoiceListXlsx = async (db: ShipERPDatabase, invoices: Invoice[]) => {
  const reg: XCell[][] = [
    [B('Invoice no.'), B('Date'), B('Customer'), B('Booking'), B('Currency'), B('Subtotal'), B('VAT'), B('Total'), B('Rate'), B('Total EGP'), B('Status'), B('Paid on')],
    ...invoices.map((inv) => {
      const bk = db.bookings.find((b) => b.id === inv.booking_id);
      const egp = inv.currency === 'EGP' ? n(inv.amount) : inv.rate ? Math.round(toMinor(inv.amount) * parseFloat(inv.rate)) / 100 : '';
      return [
        inv.no, (inv.created_at || '').slice(0, 10), inv.customer, bk?.no || '', inv.currency, M(totalRow('subtotal', inv)), M(inv.tax || 0), M(inv.amount),
        inv.rate ? parseFloat(inv.rate) : '', egp === '' ? '' : { v: egp, money: true }, inv.status, (inv.paid_on || '').slice(0, 10),
      ];
    }),
  ];
  const lines: XCell[][] = [
    [B('Invoice no.'), B('Customer'), B('Code'), B('Description'), B('Qty'), B('Unit price'), B('Taxable'), B('Amount'), B('Currency')],
    ...invoices.flatMap((inv) =>
      invoiceLines(inv).map((l, i) => [inv.no, inv.customer, l.item || '', l.desc, parseFloat(String(l.qty)) || 1, M(l.unit), l.tx && inv.taxable ? 'Yes' : 'No', M(itemCell('amount', l, i, inv)), inv.currency])
    ),
  ];
  const blob = await buildXlsx([
    { name: 'Invoices', rows: reg, widths: [18, 12, 34, 20, 9, 14, 12, 14, 12, 16, 9, 12] },
    { name: 'Charge lines', rows: lines, widths: [18, 30, 10, 46, 7, 14, 9, 14, 9] },
  ]);
  downloadBlob(blob, `invoices-${new Date().toISOString().slice(0, 10)}.xlsx`);
};
