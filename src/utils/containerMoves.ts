/**
 * Container storage (gate / yard move log) rules: validation, link checks
 * before edit or delete, and display helpers. Pure functions, no React.
 */
import type { ContainerMove, ShipERPDatabase } from '../types/erp';
import { checkContainerNo } from './siFields';
import { fmtDate } from './dates';

export const MOVE_EVENTS: Array<{ value: ContainerMove['event']; label: string }> = [
  { value: 'gate_in', label: 'Gate-In (Depot Arrival)' },
  { value: 'gate_out', label: 'Gate-Out (Depot Exit / Haulage)' },
  { value: 'load_vessel', label: 'Loaded Onboard Vessel' },
  { value: 'discharge_vessel', label: 'Discharged From Vessel' },
  { value: 'transfer', label: 'Inter-terminal Transfer' },
  { value: 'repair', label: 'Workshop Repair' },
  { value: 'survey', label: 'Survey / Inspection' },
];

export const MOVE_CONDITIONS: Array<NonNullable<ContainerMove['cond']>> = ['normal', 'damaged', 'needs repair'];

/** EIR condition, mapping the old "sound" value (renamed to "normal") and blanks to "normal". */
export function normCond(c?: string): NonNullable<ContainerMove['cond']> {
  return c === 'damaged' || c === 'needs repair' ? c : 'normal';
}

export interface MoveDraft {
  cno: string;
  ctype: string;
  event: ContainerMove['event'];
  date: string;
  loc: string;
  seal: string;
  cond: NonNullable<ContainerMove['cond']>;
  note: string;
}

const s = (v: unknown) => String(v ?? '').trim();
export const normCno = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();

/** Storage locations are stored by name; old records may hold a location id. */
export function locationName(db: ShipERPDatabase, loc?: string): string {
  const v = s(loc);
  if (!v) return '';
  const list = ((db.m?.storage_locations as Array<Record<string, unknown>> | undefined) || []);
  const byId = list.find((l) => s(l.id) === v);
  return byId ? s(byId.name) : v;
}

export function draftFromMove(db: ShipERPDatabase, m: ContainerMove): MoveDraft {
  return {
    cno: m.cno,
    ctype: m.ctype || '',
    event: m.event,
    date: m.date,
    loc: locationName(db, m.loc),
    seal: m.seal || '',
    cond: normCond(m.cond),
    note: m.note || '',
  };
}

const textMentions = (text: unknown, cno: string) => normCno(s(text)).includes(cno);

/**
 * Charges already billed for this container (customer invoices or vendor
 * bills whose lines name the container number). These block delete and lock
 * the container no., event and date on edit, because storage / D&D days were
 * computed from them.
 */
export function moveBillingLinks(db: ShipERPDatabase, m: Pick<ContainerMove, 'cno'>): string[] {
  const cno = normCno(m.cno);
  if (!cno) return [];
  const out: string[] = [];
  for (const inv of db.invoices || []) {
    if ((inv.lines || []).some((l) => textMentions(l.desc, cno) || textMentions(l.item, cno))) out.push(`invoice ${inv.no}`);
  }
  for (const b of db.bills || []) {
    if ((b.lines || []).some((l) => textMentions(l.desc, cno)) || textMentions(b.notes, cno)) out.push(`vendor bill ${b.no}`);
  }
  return out;
}

/** Soft links: the move still deletes, but the user is told what it belongs to. */
export function moveSoftLinks(db: ShipERPDatabase, m: ContainerMove): string[] {
  const out: string[] = [];
  if (m.booking_id) {
    const b = db.bookings.find((x) => x.id === m.booking_id);
    out.push(`booking ${b?.no || m.booking_id}`);
  }
  if (m.ref_id) {
    const r = (db.refs || []).find((x) => x.id === m.ref_id);
    out.push(`reference ${r?.no || m.ref_id}`);
  }
  return out;
}

export interface MoveValidation {
  errors: Partial<Record<keyof MoveDraft, string>>;
  warnings: string[];
}

export function validateMove(
  db: ShipERPDatabase,
  d: MoveDraft,
  editingId?: string | null,
  today = new Date().toISOString().slice(0, 10),
): MoveValidation {
  const errors: MoveValidation['errors'] = {};
  const warnings: string[] = [];
  const cno = normCno(d.cno);

  const r = checkContainerNo(cno);
  if (!cno) errors.cno = 'Container number is required.';
  else if (r === 'format') errors.cno = 'Use ISO 6346 format: 4 letters (owner + U/J/Z/R) and 7 digits, e.g. MSKU9281727.';
  else if (r === 'check_digit') errors.cno = 'ISO 6346 check digit does not match.';

  if (!s(d.ctype)) errors.ctype = 'Container type is required.';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || isNaN(Date.parse(d.date))) errors.date = 'Enter a valid date.';
  else if (d.date > today) errors.date = 'Move date cannot be in the future.';

  const locs = ((db.m?.storage_locations as Array<Record<string, unknown>> | undefined) || []).map((l) => s(l.name).toLowerCase());
  if (!s(d.loc)) errors.loc = 'Pick a storage location.';
  else if (locs.length && !locs.includes(s(d.loc).toLowerCase()))
    errors.loc = 'Location is not in the Storage locations category. Add it there first.';

  if (!errors.cno && !errors.date) {
    const others = (db.cmoves || []).filter((m) => m.id !== editingId && normCno(m.cno) === cno);
    if (d.event === 'gate_out') {
      const lastIn = others
        .filter((m) => m.event === 'gate_in' && m.date <= d.date)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      const anyIn = others.some((m) => m.event === 'gate_in');
      if (anyIn && !lastIn) errors.date = 'Gate-out date is before the container’s gate-in.';
      if (!anyIn) warnings.push('No gate-in is recorded for this container, so storage days cannot be counted.');
    }
    if (d.event === 'gate_in') {
      const prior = others.filter((m) => m.date <= d.date).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (prior?.event === 'gate_in') warnings.push(`Container was already gated in on ${fmtDate(prior.date)} with no gate-out since.`);
    }
  }

  if ((d.cond === 'damaged' || d.cond === 'needs repair') && !s(d.note))
    warnings.push('Damaged equipment: add a note describing the damage (EIR remarks).');

  return { errors, warnings };
}

/** Build the stored record from a draft (keeps id, links and creation stamps on edit). */
export function moveFromDraft(d: MoveDraft, userEmail: string, base?: ContainerMove, id?: string, now = new Date().toISOString()): ContainerMove {
  const rec: ContainerMove & { updated_at?: string; updated_by?: string } = {
    ...(base || { id: id || '', created_at: now, created_by: userEmail, by: userEmail }),
    cno: normCno(d.cno),
    ctype: s(d.ctype),
    event: d.event,
    date: d.date,
    loc: s(d.loc),
    seal: s(d.seal).toUpperCase(),
    cond: d.cond,
    note: s(d.note),
  } as ContainerMove;
  if (base) {
    rec.updated_at = now;
    rec.updated_by = userEmail;
  }
  return rec;
}

/** Human summary of what changed, for the audit log. */
export function diffMove(db: ShipERPDatabase, before: ContainerMove, after: ContainerMove): string {
  const fields: Array<[keyof ContainerMove, string]> = [
    ['cno', 'container'], ['ctype', 'type'], ['event', 'event'], ['date', 'date'],
    ['loc', 'location'], ['seal', 'seal'], ['cond', 'condition'], ['note', 'note'],
  ];
  const parts: string[] = [];
  for (const [k, label] of fields) {
    const a = k === 'loc' ? locationName(db, before.loc) : s(before[k]);
    const b = k === 'loc' ? locationName(db, after.loc) : s(after[k]);
    if (a !== b) parts.push(`${label}: ${a || '—'} → ${b || '—'}`);
  }
  return parts.join('; ') || 'no changes';
}
