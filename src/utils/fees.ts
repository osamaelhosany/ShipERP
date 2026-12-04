import { Booking, BillOfLading, FeeKind, FeeLogItem, FeeTariff, FeeTiming, Invoice, ShipERPDatabase } from '../types/erp';
import { toMinor, fromMinor } from './calculations';
import { voyageKeyOf } from './manifest';

/** What a fee is attached to. Decides which documents the form asks for. */
export type FeeScope = 'booking' | 'bl' | 'voyage';
export type FeeBasis = 'per_bl' | 'per_booking' | 'per_container';

export interface FeeKindDef {
  key: FeeKind;
  label: string;
  /** Service item / Tariffs and charges "Charge" name used to look up lane tariffs. */
  charge: string;
  scope: FeeScope;
  basis: FeeBasis;
  /** Invoice.fee_type when billed. */
  invoiceType: 'amendment' | 'cancellation';
  /** Fallback default when no tariff is set (USD). */
  dflt: string;
  /** Amendment touches the manifest / ACI data filed with customs. */
  customs: boolean;
  hint: string;
}

export const FEE_KINDS: FeeKindDef[] = [
  { key: 'bl_amend', label: 'B/L amendment', charge: 'B/L amendment fee', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '85.00', customs: false, hint: 'Change to a draft or issued B/L at the shipper’s request.' },
  { key: 'bl_correct_pre', label: 'Correction before manifest', charge: 'B/L correction fee (pre-manifest)', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '50.00', customs: false, hint: 'Correction requested after SI cut-off but before the manifest is filed.' },
  { key: 'bl_correct_post', label: 'Correction after manifest', charge: 'B/L correction fee (post-manifest)', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '150.00', customs: true, hint: 'Manifest already filed: the line must also file a manifest / ACI amendment.' },
  { key: 'manifest_post_load', label: 'Manifest amendment after loading', charge: 'Manifest amendment fee', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '120.00', customs: true, hint: 'Cargo on board: amendment filed with customs at load / discharge port. Customs fines are recharged separately.' },
  { key: 'booking_amend', label: 'Booking amendment', charge: 'Booking amendment fee', scope: 'booking', basis: 'per_booking', invoiceType: 'amendment', dflt: '50.00', customs: false, hint: 'Change of vessel, equipment, quantity or routing on a confirmed booking.' },
  { key: 'booking_cancel', label: 'Booking cancellation', charge: 'Booking cancellation fee', scope: 'booking', basis: 'per_container', invoiceType: 'cancellation', dflt: '150.00', customs: false, hint: 'Late cancellation or no-show; usually per container after cut-off.' },
  { key: 'switch_bl', label: 'Switch B/L', charge: 'Switch B/L fee', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '250.00', customs: false, hint: 'Second set of B/Ls issued in exchange for the first (traders). Collect full original set first.' },
  { key: 'telex_release', label: 'Telex release', charge: 'Telex release fee', scope: 'bl', basis: 'per_bl', invoiceType: 'amendment', dflt: '50.00', customs: false, hint: 'Originals surrendered at origin; release without paper at destination.' },
  { key: 'cod', label: 'Change of destination (COD)', charge: 'Change of destination (COD)', scope: 'bl', basis: 'per_container', invoiceType: 'amendment', dflt: '300.00', customs: true, hint: 'New port of discharge after loading. Extra freight and re-handling costs are billed separately.' },
  { key: 'late_si', label: 'Late SI', charge: 'Late SI fee', scope: 'booking', basis: 'per_bl', invoiceType: 'amendment', dflt: '75.00', customs: false, hint: 'Shipping instruction received after the SI cut-off.' },
  { key: 'late_vgm', label: 'Late VGM', charge: 'Late VGM fee', scope: 'booking', basis: 'per_container', invoiceType: 'amendment', dflt: '50.00', customs: false, hint: 'SOLAS VGM received after the VGM cut-off; container may roll.' },
];

const LEGACY: Record<string, FeeKind> = { booking: 'booking_amend', bl: 'bl_amend', manifest: 'manifest_post_load', cancel: 'booking_cancel' };

export const normalizeKind = (t: string | undefined): FeeKind =>
  (LEGACY[t || ''] || (FEE_KINDS.some((k) => k.key === t) ? t : 'bl_amend')) as FeeKind;

export const kindDef = (t: string | undefined): FeeKindDef => FEE_KINDS.find((k) => k.key === normalizeKind(t))!;

export const TIMING_LABEL: Record<FeeTiming, string> = {
  before_cutoff: 'Before cut-off',
  after_cutoff: 'After cut-off',
  after_manifest: 'After manifest',
  after_sailing: 'After sailing',
};

/** Fields commonly amended on bookings / B/Ls (free text is allowed too). */
export const AMEND_FIELDS = [
  'Shipper',
  'Consignee',
  'Notify party',
  'Cargo description / HS code',
  'Packages / weight / CBM',
  'Containers / seals',
  'Marks & numbers',
  'Port of discharge',
  'Place of delivery',
  'Freight terms (prepaid / collect)',
  'B/L type',
  'ACID / importer tax no.',
  'Vessel / voyage',
  'Equipment type / quantity',
  'Other',
];

const day = (v?: string) => (v ? String(v).slice(0, 10) : '');

export function manifestFiled(db: ShipERPDatabase, voyageKey?: string): boolean {
  if (!voyageKey) return false;
  const v = (db.voy || {})[voyageKey] || {};
  return v.status === 'final' || ['submitted', 'accepted', 'amended'].includes(v.nafeza?.status);
}

/**
 * Where the request falls against the shipment milestones. Later stages win:
 * sailing (on-board date or ETD passed) > manifest filed > SI / doc cut-off passed.
 */
export function feeTiming(
  db: ShipERPDatabase,
  ctx: { booking?: Booking; bl?: BillOfLading; voyageKey?: string },
  requestedOn: string
): FeeTiming {
  const on = day(requestedOn) || day(new Date().toISOString());
  const { booking, bl } = ctx;
  const vk = ctx.voyageKey || (bl ? voyageKeyOf(bl) : booking ? voyageKeyOf(booking) : '');
  const sailed = day(bl?.on_board_date) || day(booking?.etd_pol);
  if (sailed && on >= sailed) return 'after_sailing';
  if (manifestFiled(db, vk)) return 'after_manifest';
  const cut = day(booking?.si_cutoff) || day(booking?.cutoff_dry);
  if (cut && on > cut) return 'after_cutoff';
  return 'before_cutoff';
}

export interface TariffQuote {
  amount: string;
  currency: string;
  source: string;
}

/**
 * Unit amount for a fee kind. A matching line in Masters > Tariffs and charges
 * (same charge name, lane matches or is blank, valid on the date) wins over the
 * fee defaults kept on this screen.
 */
export function tariffFor(
  db: ShipERPDatabase,
  kind: FeeKind,
  lane: { pol?: string; pod?: string },
  on: string
): TariffQuote {
  const def = kindDef(kind);
  const lc = (x: unknown) => String(x ?? '').trim().toLowerCase();
  const d = day(on);
  const lines = ((db.m?.tariffs as any[]) || []).filter(
    (t) =>
      t.active !== false &&
      lc(t.charge) === lc(def.charge) &&
      (!t.pol || lc(t.pol) === lc(lane.pol)) &&
      (!t.pod || lc(t.pod) === lc(lane.pod)) &&
      (!t.valid_from || !d || day(t.valid_from) <= d) &&
      (!t.valid_to || !d || day(t.valid_to) >= d)
  );
  // Most specific lane first.
  lines.sort((a, b) => (b.pol ? 1 : 0) + (b.pod ? 1 : 0) - ((a.pol ? 1 : 0) + (a.pod ? 1 : 0)));
  const hit = lines[0];
  if (hit && toMinor(hit.amount) > 0) {
    return {
      amount: fromMinor(toMinor(hit.amount)),
      currency: hit.currency || db.fees?.cur || 'USD',
      source: `Tariff: ${hit.charge}${hit.pol || hit.pod ? ` ${hit.pol || '*'}-${hit.pod || '*'}` : ''}`,
    };
  }
  const f: Partial<FeeTariff> = db.fees || {};
  const legacy: Partial<Record<FeeKind, string | undefined>> = {
    booking_amend: f.amend_booking,
    bl_amend: f.amend_bl,
    manifest_post_load: f.amend_manifest,
    booking_cancel: f.cancel_booking,
  };
  const amt = f.rates?.[kind] ?? legacy[kind] ?? def.dflt;
  return { amount: fromMinor(toMinor(amt || '0')), currency: f.cur || 'USD', source: 'Fee defaults' };
}

export function feeTotals(unit: string, qty: number, taxable: boolean, taxRate: string | number) {
  const sub = Math.round(toMinor(unit) * Math.max(1, qty || 1));
  const tax = taxable ? Math.round((sub * (parseFloat(String(taxRate)) || 0)) / 100) : 0;
  return { subtotal: fromMinor(sub), tax: fromMinor(tax), total: fromMinor(sub + tax) };
}

/** The invoice a fee was billed on, if it still exists. */
export function feeInvoice(db: ShipERPDatabase, f: FeeLogItem): Invoice | undefined {
  if (!f.invoice_id && !f.invoice) return undefined;
  return (db.invoices || []).find((i) => (f.invoice_id ? i.id === f.invoice_id : i.no === f.invoice));
}

export type FeeState = 'pending' | 'approved' | 'rejected' | 'waived' | 'invoiced' | 'paid';

export function feeState(db: ShipERPDatabase, f: FeeLogItem): FeeState {
  const inv = feeInvoice(db, f);
  if (inv) return inv.status === 'paid' ? 'paid' : 'invoiced';
  if (f.approval === 'rejected') return 'rejected';
  if (f.approval === 'pending') return 'pending';
  if (f.waived) return 'waived';
  // Fees recorded before approvals existed count as approved.
  return 'approved';
}

/** Total of a fee in its own currency (falls back to unit x qty for legacy rows). */
export const feeTotal = (f: FeeLogItem): string =>
  f.total || feeTotals(f.fee, f.qty || 1, !!f.taxable, f.tax_rate || 0).total;
