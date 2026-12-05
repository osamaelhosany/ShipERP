/**
 * B/L container lines: the per-box particulars of a bill of lading
 * (container no., type, seals, packages, gross / net weight, CBM, VGM).
 *
 * Pure helpers, no React and no db import (db.ts uses migrateBlLines on load).
 * The B/L keeps its legacy single-value fields (container_no, seal_no,
 * gross_weight, ...) in sync as joined lists / totals so every older reader
 * (manifest, fees, cargo documents) keeps working.
 */
import type { BillOfLading, BlContainerLine, Booking, ShippingInstructionDoc } from '../types/erp';
import { checkContainerNo } from './iso6346.ts';

const lineId = () => 'bl' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const normCtr = (v?: string) => (v || '').replace(/[\s-]/g, '').toUpperCase();

/** "61,920" / "61920 KGS" / 61920 -> 61920 */
const n = (v: unknown): number => {
  const x = parseFloat(String(v ?? '').replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return isNaN(x) ? 0 : x;
};

const splitList = (v?: string): string[] =>
  (v || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export const emptyBlLine = (type = '40HC'): BlContainerLine => ({
  id: lineId(),
  container_no: '',
  container_type: type,
  seal_no: '',
  packages: '',
  package_kind: '',
  gross_kg: '',
  net_kg: '',
  cbm: '',
  tare_kg: '',
  vgm_kg: '',
});

/** "2400 CARTONS" -> { count: "2400", kind: "CARTONS" } */
export const splitPackages = (v?: string | number): { count: string; kind: string } => {
  const s = String(v ?? '').trim();
  const m = /^([\d,.]+)\s*(.*)$/.exec(s);
  return m ? { count: m[1].replace(/,/g, ''), kind: m[2].trim().toUpperCase() } : { count: '', kind: s.toUpperCase() };
};

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/**
 * The B/L's container lines. A B/L saved before lines existed is turned into
 * lines from its container_no / seal_no (comma-separated lists allowed); a
 * single container carries the B/L's weights, CBM and packages.
 */
export const blLinesOf = (bl: Partial<BillOfLading>): BlContainerLine[] => {
  if (bl.containers && bl.containers.length) return bl.containers;
  const nos = splitList(bl.container_no);
  if (!nos.length) return [];
  const seals = splitList(bl.seal_no);
  const types = splitList(bl.container_type);
  const one = nos.length === 1;
  const pk = splitPackages(bl.packages);
  return nos.map((no, i) => ({
    id: lineId(),
    container_no: normCtr(no),
    container_type: types[i] || types[0] || '',
    seal_no: seals[i] || (one ? str(bl.seal_no) : ''),
    packages: one ? pk.count : '',
    package_kind: one ? pk.kind || str(bl.package_kind) : str(bl.package_kind),
    gross_kg: one ? str(bl.gross_weight) : '',
    net_kg: one ? str(bl.net_weight) : '',
    cbm: one ? str(bl.cbm) : '',
    tare_kg: one ? str(bl.tare_weight) : '',
    vgm_kg: '',
  }));
};

/** A line counts once it has any particulars typed in. */
export const isFilledLine = (c: BlContainerLine) =>
  !!(c.container_no || c.seal_no || n(c.packages) || n(c.gross_kg) || n(c.net_kg) || n(c.cbm));

export interface BlTotals {
  count: number;
  teu: number;
  packages: number;
  /** The common package kind, or "PACKAGES" when the lines mix kinds. */
  kind: string;
  gross: number;
  net: number;
  cbm: number;
  tare: number;
  vgm: number;
}

const teu = (type?: string) => (/^(4|L|M)/i.test((type || '').replace(/\s/g, '')) ? 2 : 1);

export const blTotals = (lines: BlContainerLine[]): BlTotals => {
  const used = lines.filter(isFilledLine);
  const kinds = Array.from(new Set(used.map((c) => (c.package_kind || '').trim().toUpperCase()).filter(Boolean)));
  return {
    count: used.filter((c) => c.container_no).length || used.length,
    teu: used.reduce((s, c) => s + teu(c.container_type), 0),
    packages: used.reduce((s, c) => s + n(c.packages), 0),
    kind: kinds.length === 1 ? kinds[0] : kinds.length ? 'PACKAGES' : '',
    gross: round3(used.reduce((s, c) => s + n(c.gross_kg), 0)),
    net: round3(used.reduce((s, c) => s + n(c.net_kg), 0)),
    cbm: round3(used.reduce((s, c) => s + n(c.cbm), 0)),
    tare: used.reduce((s, c) => s + n(c.tare_kg), 0),
    vgm: used.reduce((s, c) => s + n(c.vgm_kg), 0),
  };
};

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Legacy single-value fields derived from the lines, so the rest of ShipERP
 * (manifest, cargo docs, fees) reads a multi-container B/L correctly.
 * Weights / CBM / packages are only overwritten when the lines carry them.
 */
export const legacyFromLines = (lines: BlContainerLine[]): Partial<BillOfLading> => {
  const used = lines.filter(isFilledLine);
  const t = blTotals(used);
  const types = Array.from(new Set(used.map((c) => c.container_type).filter(Boolean)));
  const out: Partial<BillOfLading> = {
    containers: used,
    container_no: used.map((c) => normCtr(c.container_no)).filter(Boolean).join(', '),
    seal_no: used.map((c) => c.seal_no.trim()).filter(Boolean).join(', '),
    container_type: types.join(', '),
  };
  if (t.tare) out.tare_weight = String(t.tare);
  if (t.packages) out.packages = `${t.packages}${t.kind ? ' ' + t.kind : ''}`;
  if (t.kind) out.package_kind = t.kind;
  if (t.gross) out.gross_weight = String(t.gross);
  if (t.net) out.net_weight = String(t.net);
  if (t.cbm) out.cbm = String(t.cbm);
  return out;
};

/**
 * Lines from a booking: the shipping instruction's container lines when one
 * exists (they carry packages, CBM and weights), merged with the booking's
 * Containers & VGM list (seal, tare, VGM). Falls back to the VGM list alone.
 */
export const linesFromBooking = (booking?: Partial<Booking>, si?: Partial<ShippingInstructionDoc>): BlContainerLine[] => {
  const vgm = (booking?.vgm?.containers || []).filter((c) => c.container_no || n(c.cargo_weight_kg));
  const byNo = new Map(vgm.map((c) => [normCtr(c.container_no), c]));
  const siLines = (si?.containers || []).filter((c) => c.container_no || n(c.cargo_weight_kg) || n(c.packages));
  if (siLines.length) {
    const seen = new Set<string>();
    const out: BlContainerLine[] = siLines.map((c) => {
      const v = byNo.get(normCtr(c.container_no));
      seen.add(normCtr(c.container_no));
      return {
        id: lineId(),
        container_no: normCtr(c.container_no),
        container_type: c.container_type || v?.container_type || booking?.container_type || '',
        seal_no: c.seal_no || [v?.seal_no, v?.shipper_seal, v?.customs_seal].filter(Boolean).join(' / '),
        packages: c.packages || '',
        package_kind: (c.package_kind || '').toUpperCase(),
        gross_kg: c.cargo_weight_kg || v?.cargo_weight_kg || '',
        net_kg: '',
        cbm: c.cbm || '',
        tare_kg: c.tare_weight_kg || v?.tare_weight_kg || '',
        vgm_kg: v?.vgm_weight_kg || '',
      };
    });
    vgm.filter((v) => v.container_no && !seen.has(normCtr(v.container_no))).forEach((v) => out.push(fromVgm(v, booking)));
    return out;
  }
  return vgm.map((v) => fromVgm(v, booking));
};

const fromVgm = (v: NonNullable<Booking['vgm']>['containers'][number], booking?: Partial<Booking>): BlContainerLine => ({
  id: lineId(),
  container_no: normCtr(v.container_no),
  container_type: v.container_type || booking?.container_type || '',
  seal_no: [v.seal_no, v.shipper_seal, v.customs_seal].filter(Boolean).join(' / '),
  packages: '',
  package_kind: '',
  gross_kg: v.cargo_weight_kg || '',
  net_kg: '',
  cbm: '',
  tare_kg: v.tare_weight_kg || '',
  vgm_kg: v.vgm_weight_kg || '',
});

/**
 * Errors per line, keyed "<row>.<field>": ISO 6346 format and check digit,
 * duplicates, net above gross, and a VGM that is lighter than the cargo.
 */
export const validateBlLines = (lines: BlContainerLine[]): Record<string, string> => {
  const e: Record<string, string> = {};
  const seen = new Map<string, number>();
  lines.forEach((c, i) => {
    if (!isFilledLine(c)) return;
    const no = normCtr(c.container_no);
    if (!no) e[`${i}.container_no`] = 'Container no. is required';
    else {
      const res = checkContainerNo(no);
      if (res === 'format') e[`${i}.container_no`] = 'Format: ABCU1234567 (ISO 6346)';
      else if (res === 'check_digit') e[`${i}.container_no`] = 'Wrong ISO 6346 check digit';
      if (seen.has(no)) e[`${i}.container_no`] = `Duplicate of line ${(seen.get(no) || 0) + 1}`;
      seen.set(no, i);
    }
    if (n(c.net_kg) > n(c.gross_kg) && n(c.gross_kg) > 0) e[`${i}.net_kg`] = 'Net exceeds gross';
    if (n(c.vgm_kg) && n(c.gross_kg) && n(c.vgm_kg) < n(c.gross_kg)) e[`${i}.vgm_kg`] = 'VGM below cargo gross';
  });
  return e;
};

/** One-off migration on load: give every B/L that has a container but no lines its line(s). */
export const migrateBlLines = (bls: BillOfLading[] | undefined): number => {
  let changed = 0;
  (bls || []).forEach((bl) => {
    if (bl.containers && bl.containers.length) return;
    const lines = blLinesOf(bl);
    if (lines.length) {
      bl.containers = lines;
      changed++;
    }
  });
  return changed;
};

/** Multi-line party block (name, address, city / country, tax no., contact) from a customer or agent record. */
export const partyBlock = (p?: Record<string, unknown> | null): string => {
  if (!p) return '';
  const s = (k: string) => String(p[k] ?? '').trim();
  const cityLine = [s('city'), s('country')].filter(Boolean).join(', ');
  const contact = [s('phone') && `TEL: ${s('phone')}`, s('email') && `EMAIL: ${s('email')}`].filter(Boolean).join('  ');
  return [
    (s('legal') || s('name')).toUpperCase(),
    s('address'),
    cityLine,
    s('tax_no') && `TAX ID: ${s('tax_no')}`,
    contact,
  ]
    .filter(Boolean)
    .join('\n');
};

const WORDS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN'];
/** "3" -> "THREE (3)"; text such as "THREE (3)" is left as typed. */
export const originalsText = (v?: string): string => {
  const s = (v || '').trim();
  if (/^\d{1,2}$/.test(s)) return `${WORDS[Number(s)] || s} (${Number(s)})`;
  return s;
};
