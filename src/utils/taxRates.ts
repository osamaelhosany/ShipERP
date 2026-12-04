/**
 * Tax rates maintained by the line (VAT, corporate income tax, withholding tax, stamp duty).
 * Rates are dated: a document takes the rate in force on its own date, so a later change
 * never alters documents already issued.
 */
import { ShipERPDatabase, TaxRate } from '../types/erp';

export const TAX_KINDS: Array<{ value: TaxRate['kind']; label: string }> = [
  { value: 'vat', label: 'VAT' },
  { value: 'income', label: 'Corporate income tax' },
  { value: 'withholding', label: 'Withholding tax' },
  { value: 'stamp', label: 'Stamp duty' },
  { value: 'other', label: 'Other' },
];

/** Egyptian rates in force at go-live; the line edits or supersedes them from Tax rates. */
export function defaultTaxRates(): TaxRate[] {
  const at = new Date().toISOString();
  const r = (id: string, name: string, kind: TaxRate['kind'], rate: string, from: string, extra: Partial<TaxRate> = {}): TaxRate => ({ id, name, kind, rate, from, active: true, created_at: at, created_by: 'system', ...extra });
  return [
    r('tax-vat-14', 'VAT standard rate', 'vat', '14', '2017-07-01', { is_default: true, acct_code: '2210', notes: 'VAT Law 67/2016' }),
    r('tax-cit-22.5', 'Corporate income tax', 'income', '22.5', '2014-01-01', { is_default: true, notes: 'Income Tax Law 91/2005 as amended' }),
    r('tax-wht-svc', 'Withholding tax - services', 'withholding', '3', '2020-01-01', { is_default: true }),
    r('tax-wht-sup', 'Withholding tax - supplies', 'withholding', '1', '2020-01-01'),
    r('tax-wht-prof', 'Withholding tax - professional fees', 'withholding', '5', '2020-01-01'),
  ];
}

/** Seeds the default rates once, keeping the old report setting for income tax if it was changed. */
export function ensureTaxRates(db: ShipERPDatabase): ShipERPDatabase {
  if (db.taxrates) return db;
  const rates = defaultTaxRates();
  const old = db.rpt?.tax;
  if (old != null && old !== '' && Number(old) !== 22.5) {
    const cit = rates.find((x) => x.kind === 'income')!;
    cit.rate = String(old);
  }
  return { ...db, taxrates: rates };
}

const inForce = (t: TaxRate, date: string) => t.active && t.from <= date && (!t.to || t.to >= date);

/** Rates of a kind in force on a date, default first then newest. */
export function ratesOn(db: ShipERPDatabase, kind: TaxRate['kind'], date: string): TaxRate[] {
  const d = (date || new Date().toISOString()).slice(0, 10);
  return (db.taxrates || [])
    .filter((t) => t.kind === kind && inForce(t, d))
    .sort((a, b) => Number(!!b.is_default) - Number(!!a.is_default) || b.from.localeCompare(a.from));
}

/** The rate (percent string) of a kind in force on a date, or the fallback. */
export function taxRateOn(db: ShipERPDatabase, kind: TaxRate['kind'], date: string, fallback = ''): string {
  return ratesOn(db, kind, date)[0]?.rate ?? fallback;
}

/** VAT percent for a document date. */
export const vatRateOn = (db: ShipERPDatabase, date: string) => taxRateOn(db, 'vat', date, '14');

/** Corporate income tax percent for a period ending on a date. */
export const incomeTaxRateOn = (db: ShipERPDatabase, date: string) => Number(taxRateOn(db, 'income', date, String(db.rpt?.tax ?? 22.5))) || 0;

/** Validation for the setup screen. */
export function checkTaxRate(db: ShipERPDatabase, t: TaxRate): string | null {
  if (!t.name.trim()) return 'Enter a name.';
  const n = Number(t.rate);
  if (t.rate === '' || isNaN(n) || n < 0 || n > 100) return 'Rate must be a percent between 0 and 100.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.from)) return 'Enter the date the rate starts.';
  if (t.to && t.to < t.from) return 'The end date must be after the start date.';
  if (t.is_default && t.active) {
    const clash = (db.taxrates || []).find(
      (o) => o.id !== t.id && o.kind === t.kind && o.is_default && o.active && o.from <= (t.to || '9999-12-31') && (!o.to || o.to >= t.from)
    );
    if (clash) return `"${clash.name}" is already the default ${t.kind === 'vat' ? 'VAT' : t.kind} rate for part of this period. Set an end date on it first.`;
  }
  return null;
}
