/**
 * Sea cargo manifest helpers: which B/Ls (shipments) a voyage manifest carries,
 * its draft/final lifecycle, and the cargo analysis that feeds Manifest reports.
 *
 * Manifest state lives in db.voy[voyageKey] next to the ship particulars:
 *   bl_ids        selected B/L ids (absent = every issued/released B/L of the voyage)
 *   status        'draft' | 'final'
 *   finalised_at  ISO timestamp, finalised_by  user email
 */
import type { BillOfLading, Booking, ShipERPDatabase } from '../types/erp';

export type ManifestStatus = 'draft' | 'final';

export interface ManifestMeta {
  bl_ids?: string[];
  status?: ManifestStatus;
  finalised_at?: string;
  finalised_by?: string;
  [key: string]: any;
}

export const voyageKeyOf = (b: { vessel: string; voyage_no: string }) => `${b.vessel} / ${b.voyage_no}`;

export const isManifestable = (b: BillOfLading) => b.status === 'issued' || b.status === 'released';

export function manifestMeta(db: ShipERPDatabase, voyageKey: string): ManifestMeta {
  return (db.voy && db.voy[voyageKey]) || {};
}

export function manifestStatus(db: ShipERPDatabase, voyageKey: string): ManifestStatus {
  return manifestMeta(db, voyageKey).status === 'final' ? 'final' : 'draft';
}

/** Every B/L that may go on this voyage's manifest (issued or released). */
export function eligibleBls(db: ShipERPDatabase, voyageKey: string): BillOfLading[] {
  return db.bls.filter((b) => isManifestable(b) && voyageKeyOf(b) === voyageKey);
}

/**
 * B/Ls actually on the manifest. A final manifest keeps the B/Ls it was
 * finalised with, even if one is later amended; a draft follows the selection.
 */
export function manifestBls(db: ShipERPDatabase, voyageKey: string): BillOfLading[] {
  const meta = manifestMeta(db, voyageKey);
  if (meta.status === 'final' && Array.isArray(meta.bl_ids)) {
    const ids = new Set(meta.bl_ids);
    return db.bls.filter((b) => ids.has(b.id));
  }
  const pool = eligibleBls(db, voyageKey);
  if (!Array.isArray(meta.bl_ids)) return pool;
  const ids = new Set(meta.bl_ids);
  return pool.filter((b) => ids.has(b.id));
}

/** All voyage keys that have a manifest: eligible B/Ls or a saved final manifest. */
export function manifestVoyageKeys(db: ShipERPDatabase): string[] {
  const keys = new Set<string>();
  db.bls.filter(isManifestable).forEach((b) => keys.add(voyageKeyOf(b)));
  Object.entries(db.voy || {}).forEach(([k, v]) => {
    if (v && v.status === 'final') keys.add(k);
  });
  return [...keys];
}

/** Container numbers on a B/L; several may be listed with commas, semicolons or new lines. */
export function containerNumbers(b: BillOfLading): string[] {
  return String(b.container_no || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** TEU factor from an ISO 6346 size/type code or a trade name (20GP, 40HC, 45G1, 22R1...). */
export function teuFactor(type?: string): number {
  const t = String(type || '').trim().toUpperCase();
  if (!t) return 0;
  if (t.startsWith('45') || t.startsWith('L')) return 2.25;
  if (t.startsWith('4')) return 2;
  if (t.startsWith('2')) return 1;
  return 0;
}

/** Reefer by ISO 6346 type group (R0-R9) or trade names RF / RH / REEFER. */
export function isReeferType(type?: string): boolean {
  const t = String(type || '').trim().toUpperCase();
  return /^\d{2}R\d$/.test(t) || /(RF|RH|RE|REEFER)$/.test(t);
}

const num = (v: unknown) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
};

export interface ManifestBreakdownRow {
  key: string;
  bls: number;
  containers: number;
  teu: number;
  gross_kg: number;
}

export interface ManifestSummary {
  bls: number;
  containers: number;
  teu: number;
  gross_kg: number;
  net_kg: number;
  cbm: number;
  packages: number;
  prepaid: number;
  collect: number;
  dg: number;
  reefer: number;
  byType: ManifestBreakdownRow[];
  byLane: ManifestBreakdownRow[];
  byCustomer: ManifestBreakdownRow[];
}

const port = (p?: string) => String(p || '').trim().slice(0, 5).toUpperCase() || '—';

export function summariseManifest(bls: BillOfLading[], bookings: Booking[] = []): ManifestSummary {
  const s: ManifestSummary = {
    bls: 0, containers: 0, teu: 0, gross_kg: 0, net_kg: 0, cbm: 0, packages: 0,
    prepaid: 0, collect: 0, dg: 0, reefer: 0, byType: [], byLane: [], byCustomer: [],
  };
  const maps = { type: new Map<string, ManifestBreakdownRow>(), lane: new Map<string, ManifestBreakdownRow>(), cust: new Map<string, ManifestBreakdownRow>() };
  const add = (m: Map<string, ManifestBreakdownRow>, key: string, cn: number, teu: number, kg: number) => {
    const r = m.get(key) || { key, bls: 0, containers: 0, teu: 0, gross_kg: 0 };
    r.bls += 1; r.containers += cn; r.teu += teu; r.gross_kg += kg;
    m.set(key, r);
  };

  bls.forEach((b) => {
    const bk = bookings.find((x) => x.id === b.booking_id);
    const type = String(b.container_type || bk?.container_type || '').trim().toUpperCase();
    const lcl = bk?.cargo_mode === 'lcl';
    const cn = lcl ? 0 : Math.max(containerNumbers(b).length, b.container_no || type ? 1 : 0);
    const teu = cn * teuFactor(type);
    const kg = num(b.gross_weight);

    s.bls += 1;
    s.containers += cn;
    s.teu += teu;
    s.gross_kg += kg;
    s.net_kg += num(b.net_weight);
    s.cbm += num(b.cbm);
    s.packages += num(b.packages);
    if (b.freight_terms === 'collect') s.collect += 1; else s.prepaid += 1;
    if (b.dg === 'yes') s.dg += 1;
    if (isReeferType(type) || (bk?.reefer || 0) > 0) s.reefer += 1;

    add(maps.type, lcl ? 'LCL' : type || 'Unspecified', cn, teu, kg);
    add(maps.lane, `${port(b.pol)} → ${port(b.pod)}`, cn, teu, kg);
    add(maps.cust, (bk?.customer || b.shipper || '—').split('\n')[0].trim() || '—', cn, teu, kg);
  });

  const sorted = (m: Map<string, ManifestBreakdownRow>) =>
    [...m.values()].sort((a, b) => b.teu - a.teu || b.bls - a.bls || a.key.localeCompare(b.key));
  s.byType = sorted(maps.type);
  s.byLane = sorted(maps.lane);
  s.byCustomer = sorted(maps.cust);
  s.teu = Math.round(s.teu * 100) / 100;
  return s;
}

/** Merge per-voyage breakdown rows into one list for a period report. */
export function mergeBreakdown(lists: ManifestBreakdownRow[][]): ManifestBreakdownRow[] {
  const m = new Map<string, ManifestBreakdownRow>();
  lists.flat().forEach((r) => {
    const t = m.get(r.key) || { key: r.key, bls: 0, containers: 0, teu: 0, gross_kg: 0 };
    t.bls += r.bls; t.containers += r.containers; t.teu += r.teu; t.gross_kg += r.gross_kg;
    m.set(r.key, t);
  });
  return [...m.values()].sort((a, b) => b.teu - a.teu || b.bls - a.bls || a.key.localeCompare(b.key));
}
