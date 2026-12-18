/**
 * Pure helpers that turn ShipERP records into print-ready values for the
 * selectable booking / B/L / manifest layouts. No React, no DOM: testable.
 */
import type { BillOfLading, Booking } from '../types/erp';
import { fmtDate } from './dates.ts';
import { normCtr } from './blLines.ts';

export type LayoutKey = 'A' | 'B' | 'C';
export interface PrintLayouts {
  booking: LayoutKey;
  bl: LayoutKey;
  manifest: LayoutKey;
  /** Receipt voucher: money received from clients and agents against invoices. */
  receipt: LayoutKey;
  /** Payment voucher: money paid to vendors against bills. */
  payment: LayoutKey;
}
export const DEFAULT_PRINT_LAYOUTS: PrintLayouts = { booking: 'A', bl: 'A', manifest: 'A', receipt: 'A', payment: 'A' };

export const resolveLayouts = (p?: Partial<PrintLayouts>): PrintLayouts => {
  const ok = (v: unknown): v is LayoutKey => v === 'A' || v === 'B' || v === 'C';
  return {
    booking: ok(p?.booking) ? p!.booking! : DEFAULT_PRINT_LAYOUTS.booking,
    bl: ok(p?.bl) ? p!.bl! : DEFAULT_PRINT_LAYOUTS.bl,
    manifest: ok(p?.manifest) ? p!.manifest! : DEFAULT_PRINT_LAYOUTS.manifest,
    receipt: ok(p?.receipt) ? p!.receipt! : DEFAULT_PRINT_LAYOUTS.receipt,
    payment: ok(p?.payment) ? p!.payment! : DEFAULT_PRINT_LAYOUTS.payment,
  };
};

/** HTML-escape any value before it joins a markup string. */
export const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Escape and keep line breaks. */
export const escBr = (v: unknown): string => esc(v).replace(/\r?\n/g, '<br>');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-13T18:00" -> { day: "13 Dec", date: "13 Dec 2026", time: "18:00" } without timezone shifts. */
export const splitDate = (v?: string): { day: string; date: string; time: string } | null => {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v.trim());
  if (!m) return { day: v, date: v, time: '' };
  const mon = MONTHS[parseInt(m[2], 10) - 1] || m[2];
  const day = `${parseInt(m[3], 10)} ${mon}`;
  return { day, date: `${day} ${m[1]}`, time: m[4] ? `${m[4]}:${m[5]}` : '' };
};

/** dd/mm/yyyy, no time: the one ShipERP date format (see utils/dates). */
export { fmtDate };

/** "EGALY Alexandria" -> { code: "EGALY", name: "Alexandria" } */
export const splitPort = (v?: string): { code: string; name: string } => {
  const s = (v || '').trim();
  const m = /^([A-Z]{2}[A-Z0-9]{3})\s+(.+)$/.exec(s);
  return m ? { code: m[1], name: m[2] } : { code: '', name: s };
};

export const portLabel = (v?: string): string => {
  const p = splitPort(v);
  return p.code ? `${p.name} (${p.code})` : p.name;
};

/** Parse "61,920" / "61920 KGS" / 61920 -> 61920 */
export const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
};

export const fmtNum = (n: number, dp = 0): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** "SELU4821900" -> "SELU 482190 0" (ISO 6346 print form). Leaves other strings unchanged. */
export const fmtContainer = (c?: string): string => {
  const s = (c || '').replace(/\s+/g, '').toUpperCase();
  return /^[A-Z]{4}\d{7}$/.test(s) ? `${s.slice(0, 4)} ${s.slice(4, 10)} ${s.slice(10)}` : (c || '');
};

/** ISO size type -> TEU (20' = 1, 40'/45' = 2). */
export const teuOf = (type?: string): number => {
  const t = (type || '').toUpperCase().replace(/\s/g, '');
  if (/^(4|L|M)/.test(t) || /^40|^45/.test(t)) return 2;
  return 1;
};

export interface PrintContainer {
  no: string;
  type: string;
  seal: string;
  cargoKg: string;
  tareKg: string;
  vgmKg: string;
  /** Per-line packages ("120 CARTONS"), net kg and CBM when the B/L has container lines. */
  pkgs?: string;
  netKg?: string;
  cbm?: string;
}

const splitList = (v?: string): string[] =>
  (v || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Containers for a B/L. The B/L's own container lines come first (a booking
 * may be split over several B/Ls); tare, VGM and seals missing on a line are
 * taken from the booking's Containers & VGM entry for the same box. Without
 * lines, the booking's list is used, then the B/L's legacy container_no /
 * seal_no (which may hold several values separated by commas).
 */
export const resolveContainers = (bl: Partial<BillOfLading>, booking?: Partial<Booking>): PrintContainer[] => {
  const list = booking?.vgm?.containers || [];
  const lines = (bl.containers || []).filter((c) => c.container_no || c.gross_kg || c.packages);
  if (lines.length) {
    const byNo = new Map(list.map((c) => [normCtr(c.container_no), c]));
    return lines.map((c) => {
      const v = byNo.get(normCtr(c.container_no));
      return {
        no: normCtr(c.container_no),
        type: c.container_type || v?.container_type || '',
        seal: c.seal_no || [v?.seal_no, v?.shipper_seal, v?.customs_seal].filter(Boolean).join(' / '),
        cargoKg: c.gross_kg || v?.cargo_weight_kg || '',
        tareKg: c.tare_kg || v?.tare_weight_kg || '',
        vgmKg: c.vgm_kg || v?.vgm_weight_kg || '',
        pkgs: [c.packages, c.package_kind].filter(Boolean).join(' '),
        netKg: c.net_kg || '',
        cbm: c.cbm || '',
      };
    });
  }
  if (list.length) {
    return list.map((c) => ({
      no: c.container_no,
      type: c.container_type || bl.container_type || '',
      seal: [c.seal_no, c.shipper_seal, c.customs_seal].filter(Boolean).join(' / '),
      cargoKg: c.cargo_weight_kg || '',
      tareKg: c.tare_weight_kg || '',
      vgmKg: c.vgm_weight_kg || '',
    }));
  }
  const nos = splitList(bl.container_no);
  const seals = splitList(bl.seal_no);
  return nos.map((no, i) => ({
    no,
    type: bl.container_type || '',
    seal: seals[i] || (nos.length === 1 ? bl.seal_no || '' : ''),
    cargoKg: nos.length === 1 ? String(bl.gross_weight ?? '') : '',
    tareKg: nos.length === 1 ? bl.tare_weight || '' : '',
    vgmKg: '',
  }));
};

const ONES = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
/** 3 -> "THREE", 42 -> "FORTY-TWO" (0..999) for "total containers in words". */
export const inWords = (n: number): string => {
  n = Math.floor(Math.abs(n));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' HUNDRED' + (n % 100 ? ' ' + inWords(n % 100) : '');
  return String(n);
};
