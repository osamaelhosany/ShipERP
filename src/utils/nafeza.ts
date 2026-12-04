/**
 * Egypt Nafeza / Advance Cargo Information (ACI) rules used by the NAFEZA ACID tab.
 *
 * Sources: ECA "ACI Shipping Lines Guide" v1.5 (Nafeza), carrier advisories (Maersk, ONE, ZIM)
 * and forwarder notes (Crane, DHL). The real Nafeza web services are not connected:
 * everything here is a tracked workflow fed by what the user records from the Nafeza portal.
 * Pure functions only, so they can be unit tested with `npx tsx --test`.
 */
import type { AcidRecord, BillOfLading, Invoice } from '../types/erp';
import { fmtDate } from './dates';

export const NAFEZA_RULES = {
  /** E-manifest must reach ECA through Nafeza at least 48h before berthing at the Egyptian port. */
  manifestHoursBeforeBerthing: 48,
  /** Importer files the ACI request at least 48h before loading at origin. */
  acidRequestHoursBeforeLoading: 48,
  /** Carrier practice: ACI data checked against Nafeza at least 24h before loading. */
  carrierCheckHoursBeforeLoading: 24,
  /** An unused ACID is cancelled automatically after three months. */
  acidValidityDays: 90,
};

export const isEgyptPort = (code?: string) => /^EG/i.test((code || '').trim());

export const EXEMPTION_REASONS: Record<NonNullable<AcidRecord['exempt']>, string> = {
  personal: 'Personal effects shipment',
  diplomatic: 'Diplomatic body',
  defense: 'Ministry of Defence',
  interior: 'Ministry of Interior',
  sovereign: 'Other sovereign body',
  other: 'Other (customs approval ref. required)',
};

export const CARGOX_DOCS: Array<{ key: string; label: string; required: boolean }> = [
  { key: 'invoice', label: 'Commercial invoice', required: true },
  { key: 'packing', label: 'Packing list', required: true },
  { key: 'origin', label: 'Certificate of origin', required: true },
  { key: 'bl', label: 'Bill of lading (copy with ACID)', required: true },
  { key: 'other', label: 'Other certificates (health, phyto, conformity)', required: false },
];

export type CargoxState = 'missing' | 'uploaded' | 'shared';

export const DO_STEPS: Array<{ key: keyof NonNullable<AcidRecord['release']>; label: string }> = [
  { key: 'arrival_notice_on', label: 'Arrival notice sent' },
  { key: 'charges_paid_on', label: 'Local charges / freight collected' },
  { key: 'obl_on', label: 'Original B/L surrendered (or telex / seaway)' },
  { key: 'do_on', label: 'Delivery order issued' },
  { key: 'release_on', label: 'Customs release (broker declaration cleared)' },
  { key: 'gate_out_on', label: 'Gate-out from port' },
];

export const MANIFEST_STATUSES = [
  { key: 'not_started', label: 'Not prepared' },
  { key: 'ready', label: 'Ready to file' },
  { key: 'submitted', label: 'Submitted on Nafeza' },
  { key: 'accepted', label: 'Accepted by ECA' },
  { key: 'rejected', label: 'Rejected, fix and resubmit' },
  { key: 'amended', label: 'Amendment filed' },
] as const;

export type ManifestFilingStatus = (typeof MANIFEST_STATUSES)[number]['key'];

export const MANIFEST_METHODS = [
  { key: 'cuscar', label: 'EDIFACT CUSCAR D95B upload' },
  { key: 'xml', label: 'ECA XML upload' },
  { key: 'portal', label: 'Direct entry on Nafeza portal' },
];

const digits = (s?: string) => (s || '').replace(/\D/g, '');

export function validateAcid(acid?: string): string | null {
  const v = (acid || '').trim();
  if (!v) return 'ACID is missing';
  if (!/^\d{19}$/.test(v)) return 'ACID must be exactly 19 digits';
  return null;
}

/** Egyptian importer tax registration number: 9 digits (an "EG" prefix is tolerated). */
export function validateImporterTax(tax?: string): string | null {
  const v = (tax || '').trim().toUpperCase().replace(/^EG/, '').replace(/[\s-]/g, '');
  if (!v) return 'Importer tax number is missing';
  if (!/^\d{9}$/.test(v)) return 'Importer tax number must be 9 digits';
  return null;
}

/** Foreign exporter: ISO country code, ID type 01 (company registry) or 02 (VAT), and the number. */
export function validateExporterId(cc?: string, type?: string, no?: string): string | null {
  if (!/^[A-Z]{2}$/.test((cc || '').trim().toUpperCase())) return 'Exporter country must be a 2-letter ISO code';
  if (type && !['01', '02'].includes(type)) return 'Exporter ID type must be 01 (registry) or 02 (VAT)';
  if (!(no || '').trim()) return 'Exporter registration / VAT number is missing';
  return null;
}

/** Exporter number as carried in the ECA XML manifest, e.g. US-02-1208614364. */
export function exporterNumber(cc?: string, type?: string, no?: string): string {
  const n = (no || '').trim().toUpperCase();
  const c = (cc || '').trim().toUpperCase();
  const stripped = c && n.startsWith(c) ? n.slice(c.length) : n;
  return [c, type || '02', stripped].filter(Boolean).join('-');
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate.length <= 10 ? `${isoDate}T00:00:00Z` : isoDate);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ACID validity: three months from issue unless the cargo has been manifested. */
export function acidValidity(rec: AcidRecord, nowMs = Date.now()): { expiresOn: string; daysLeft: number; expired: boolean } | null {
  if (!rec.issued_on || rec.exempt) return null;
  const expiresOn = addDays(rec.issued_on, NAFEZA_RULES.acidValidityDays);
  const daysLeft = Math.floor((new Date(`${expiresOn}T23:59:59Z`).getTime() - nowMs) / 86400000);
  const used = ['on_bl', 'manifest_submitted', 'accepted', 'cleared'].includes(rec.status);
  return { expiresOn, daysLeft, expired: daysLeft < 0 && !used };
}

export function lastCheck(rec?: AcidRecord) {
  const c = rec?.checks || [];
  return c.length ? c[c.length - 1] : undefined;
}

export interface ComplianceCheck {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
  blocking: boolean;
}

/** Per-B/L ACI checklist, mirrors what Nafeza validates on the manifest. */
export function acidChecks(rec: AcidRecord | undefined, bl: BillOfLading | undefined, nowMs = Date.now()): ComplianceCheck[] {
  if (rec?.exempt) {
    return [
      {
        key: 'exempt',
        label: `Exempt: ${EXEMPTION_REASONS[rec.exempt]}`,
        ok: !!(rec.exempt_ref || '').trim(),
        detail: rec.exempt_ref ? `Ref ${rec.exempt_ref}` : 'Record the customs approval / exemption reference',
        blocking: !(rec.exempt_ref || '').trim(),
      },
    ];
  }
  const acidErr = validateAcid(rec?.acid);
  const taxErr = validateImporterTax(rec?.importer_tax);
  const expErr = validateExporterId(rec?.exporter_cc, rec?.exporter_id_type, rec?.exporter_vat);
  const check = lastCheck(rec);
  const validity = rec ? acidValidity(rec, nowMs) : null;
  const docs = rec?.cargox || {};
  const missingDocs = CARGOX_DOCS.filter((d) => d.required && (!docs[d.key] || docs[d.key] === 'missing'));
  const onBl = !!bl && !!rec && (bl.acid_no || '') === rec.acid;
  const taxOnBl = !!bl && !!rec && digits(bl.importer_tax) === digits(rec.importer_tax);
  return [
    { key: 'acid', label: 'ACID format (19 digits)', ok: !acidErr, detail: acidErr || undefined, blocking: true },
    { key: 'tax', label: 'Importer tax no. (9 digits)', ok: !taxErr, detail: taxErr || undefined, blocking: true },
    {
      key: 'exporter',
      label: 'Exporter ID (country / type / number)',
      ok: !expErr,
      detail: expErr || exporterNumber(rec?.exporter_cc, rec?.exporter_id_type, rec?.exporter_vat),
      blocking: true,
    },
    {
      key: 'verified',
      label: 'Verified on Nafeza (ACID / tax / exporter match)',
      // Records made before the verification log existed count as verified once they reached "verified" or later.
      ok: check ? check.result === 'valid' : !!rec && (!!rec.verified_on || ['verified', 'on_bl', 'manifest_submitted', 'accepted', 'cleared'].includes(rec.status)),
      detail: check
        ? `${check.result.toUpperCase()} on ${fmtDate(check.at)}${check.request_id ? ` · req ${check.request_id}` : ''}`
        : rec?.verified_on
          ? `Verified ${rec.verified_on} (no request id recorded)`
          : 'No verification recorded',
      blocking: true,
    },
    {
      key: 'validity',
      label: 'ACID within 3-month validity',
      ok: !validity?.expired,
      detail: validity ? `Expires ${validity.expiresOn}${validity.expired ? ' (expired)' : ` (${validity.daysLeft}d left)`}` : 'Issue date not recorded',
      blocking: !!validity?.expired,
    },
    {
      key: 'on_bl',
      label: 'ACID and importer tax printed on the B/L',
      ok: onBl && taxOnBl,
      detail: !bl ? 'B/L not found' : onBl && taxOnBl ? bl.no : 'B/L fields differ from the ACID record',
      blocking: false,
    },
    {
      key: 'cargox',
      label: 'CargoX documents uploaded by the exporter',
      ok: missingDocs.length === 0,
      detail: missingDocs.length ? `Missing: ${missingDocs.map((d) => d.label).join(', ')}` : 'All required documents on CargoX',
      blocking: false,
    },
  ];
}

export type GateStatus = 'clear' | 'blocked' | 'exempt' | 'missing';

/** Loading gate: a shipment to Egypt must not be loaded without a valid, verified ACID. */
export function loadingGate(rec: AcidRecord | undefined, bl: BillOfLading | undefined, nowMs = Date.now()): { status: GateStatus; reasons: string[] } {
  if (!rec) return { status: 'missing', reasons: ['No ACID registered for this B/L'] };
  const checks = acidChecks(rec, bl, nowMs);
  const reasons = checks.filter((c) => c.blocking && !c.ok).map((c) => c.detail || c.label);
  if (rec.exempt) return { status: reasons.length ? 'blocked' : 'exempt', reasons };
  return { status: reasons.length ? 'blocked' : 'clear', reasons };
}

/** ETA (berthing) for a voyage from the manifest ship particulars. */
export function voyageEta(info: { date_arr?: string; time_arr?: string } | undefined): string | undefined {
  if (!info?.date_arr) return undefined;
  const t = /^\d{2}:\d{2}/.test(info.time_arr || '') ? (info.time_arr as string).slice(0, 5) : '00:00';
  return `${info.date_arr}T${t}`;
}

export function manifestDeadline(etaLocal?: string, nowMs = Date.now()) {
  if (!etaLocal) return null;
  const etaMs = new Date(etaLocal).getTime();
  if (isNaN(etaMs)) return null;
  const deadlineMs = etaMs - NAFEZA_RULES.manifestHoursBeforeBerthing * 3600000;
  const hoursLeft = Math.round((deadlineMs - nowMs) / 3600000);
  const level: 'overdue' | 'urgent' | 'soon' | 'ok' = hoursLeft < 0 ? 'overdue' : hoursLeft < 24 ? 'urgent' : hoursLeft < 72 ? 'soon' : 'ok';
  return { deadline: new Date(deadlineMs), hoursLeft, level };
}

export function formatHours(h: number): string {
  const a = Math.abs(h);
  const d = Math.floor(a / 24);
  return d > 0 ? `${d}d ${a % 24}h` : `${a}h`;
}

export const voyageKeyOf = (bl: Pick<BillOfLading, 'vessel' | 'voyage_no'>) => `${bl.vessel} / ${bl.voyage_no}`;

/** Egypt-bound voyages, built from B/Ls with an Egyptian port of discharge. Respects the manifest selection (db.voy[k].bl_ids) when present. */
export function egyptVoyages(bls: BillOfLading[], voy: Record<string, any> = {}): Array<{ key: string; bls: BillOfLading[]; info: any }> {
  const groups: Record<string, BillOfLading[]> = {};
  bls.filter((b) => isEgyptPort(b.pod)).forEach((b) => {
    const k = voyageKeyOf(b);
    (groups[k] = groups[k] || []).push(b);
  });
  return Object.keys(groups)
    .sort()
    .map((key) => {
      const info = voy[key] || {};
      const ids: string[] | undefined = Array.isArray(info.bl_ids) ? info.bl_ids : undefined;
      return { key, info, bls: ids ? groups[key].filter((b) => ids.includes(b.id)) : groups[key] };
    });
}

/** Release blockers before a D/O can be issued on an import B/L. */
export function releaseBlockers(bl: BillOfLading, rec: AcidRecord | undefined, invoices: Invoice[]): string[] {
  const out: string[] = [];
  const unpaid = invoices.filter((i) => i.status === 'unpaid' && ((bl.booking_id && i.booking_id === bl.booking_id) || (bl.ref_id && i.ref_id === bl.ref_id)));
  if (unpaid.length) out.push(`Unpaid invoice(s): ${unpaid.map((i) => i.no).join(', ')}`);
  if (bl.bl_type === 'original' && !rec?.release?.obl_on) out.push('Original B/L not surrendered');
  if (!bl.bl_type) out.push('B/L not issued yet');
  if (rec && !rec.exempt && !['accepted', 'cleared'].includes(rec.status)) {
    out.push('Manifest line not yet accepted by ECA');
  }
  if (!rec) out.push('No ACID record');
  return out;
}

/** B/Ls bound for Egypt that are not loaded yet and fail the loading gate (sidebar badge). */
export function pendingGateCount(bls: BillOfLading[], acids: AcidRecord[] = [], nowMs = Date.now()): number {
  return bls.filter((b) => {
    if (!isEgyptPort(b.pod) || b.status === 'issued' || b.status === 'released' || b.on_board_date) return false;
    const g = loadingGate(acids.find((a) => a.bl_id === b.id), b, nowMs).status;
    return g === 'missing' || g === 'blocked';
  }).length;
}
