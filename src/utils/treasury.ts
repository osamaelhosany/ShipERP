/**
 * Treasury day book: day-by-day cash box movements, one book per currency, with a running balance.
 *
 * Every row is a journal posting on a cash box. Rows typed into the day book post a balanced entry:
 *   money in   Dr cash box / Cr the counter account
 *   money out  Dr the counter account / Cr cash box
 * The counter account is the one chosen, or the party's control account when only a party is given
 * (client -> receivables, agent -> agent receivables, vendor -> payables, employee -> custodies).
 */
import { AccountItem, JournalEntry, PartyKind, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { LedgerError, accountBalance, accountTypeMeta, fxRate, normalizeAccountType, postEntry, postings, reverseEntry, sysAccount } from './ledger';

export const isCashBox = (a: AccountItem) => !a.is_group && normalizeAccountType(a.type, a) === 'cash';

/** Currencies that have at least one cash box. */
export function treasuryCurrencies(db: ShipERPDatabase): string[] {
  return [...new Set((db.acct || []).filter(isCashBox).map((a) => a.currency))].sort((a, b) => (a === 'EGP' ? -1 : b === 'EGP' ? 1 : a.localeCompare(b)));
}

export interface Party {
  kind: PartyKind;
  id: string;
  name: string;
}

export interface TreasuryRowInput {
  date: string;
  /** Cash box. */
  acct: string;
  employee?: Party;
  /** Client or agent. */
  party?: Party;
  vendor?: Party;
  /** Counter account; defaults to the party's control account. */
  counter?: string;
  description: string;
  ref_id?: string;
  booking_id?: string;
  bl_id?: string;
  /** Money in (debit the cash box). */
  debit?: string;
  /** Money out (credit the cash box). */
  credit?: string;
  branch_id?: string;
}

const CONTROL_PARTY: Record<string, PartyKind[]> = { ar: ['client'], agent_ar: ['agent'], ap: ['vendor'], custody: ['employee'] };

export function postTreasuryRow(db: ShipERPDatabase, r: TreasuryRowInput, user: string): { db: ShipERPDatabase; entry: JournalEntry } {
  const box = (db.acct || []).find((a) => a.id === r.acct);
  if (!box || !isCashBox(box)) throw new LedgerError('Choose the cash box.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new LedgerError('Enter the date.');
  const dr = toMinor(r.debit || 0);
  const cr = toMinor(r.credit || 0);
  if (dr < 0 || cr < 0) throw new LedgerError('Amounts cannot be negative.');
  if ((dr > 0) === (cr > 0)) throw new LedgerError('Enter either a debit (money in) or a credit (money out).');
  if (!r.description.trim()) throw new LedgerError('Enter a description.');

  let counter = r.counter ? (db.acct || []).find((a) => a.id === r.counter) : undefined;
  if (r.counter && !counter) throw new LedgerError('Account not found.');
  if (!counter) {
    const key = r.vendor ? 'ap' : r.party ? (r.party.kind === 'agent' ? 'agent_ar' : 'ar') : r.employee ? 'custody' : '';
    counter = key ? sysAccount(db, key as 'ap' | 'ar' | 'agent_ar' | 'custody') : undefined;
    if (!counter) throw new LedgerError('Choose the account type (the other side of the movement).');
  }
  if (counter.is_group) throw new LedgerError('Choose a postable account, not a group.');
  if (counter.id === box.id) throw new LedgerError('The account must differ from the cash box.');

  // The counter line carries the party its control account needs; others are kept on the entry for display.
  const named = [r.employee, r.party, r.vendor].filter(Boolean) as Party[];
  const need = counter.sys ? CONTROL_PARTY[counter.sys] : undefined;
  let lineParty: Party | undefined;
  if (need) {
    lineParty = named.find((p) => need.includes(p.kind));
    if (!lineParty) throw new LedgerError(`${counter.name} needs the ${need[0] === 'employee' ? 'employee' : need[0]} on the row.`);
  } else lineParty = r.vendor || r.party || r.employee;

  const inflow = dr > 0;
  const amount = fromMinor(inflow ? dr : cr);
  const rate = fxRate(db, box.currency, r.date);
  const memo = r.description.trim();
  const counterAmount = counter.currency === box.currency ? amount : fromMinor(Math.round((toMinor(amount) * rate) / (fxRate(db, counter.currency, r.date) || 1)));
  return postEntry(
    db,
    {
      date: r.date,
      memo,
      source: 'treasury',
      ref_id: r.ref_id || undefined,
      booking_id: r.booking_id || undefined,
      bl_id: r.bl_id || undefined,
      parties: named,
      branch_id: r.branch_id,
      lines: [
        { acct: box.id, amount, rate, side: inflow ? 'debit' : 'credit', memo },
        {
          acct: counter.id,
          amount: counterAmount,
          side: inflow ? 'credit' : 'debit',
          memo,
          ...(lineParty ? { party_kind: lineParty.kind, party_id: lineParty.id, party_name: lineParty.name } : {}),
        },
      ],
    },
    user
  );
}

/* ------------------------------------------------------------------ the day book */

export interface DayBookRow {
  id: string;
  entry_id?: string;
  no: string;
  date: string;
  source: string;
  box: string;
  employee: string;
  party: string;
  vendor: string;
  account: string;
  account_type: string;
  description: string;
  reference: string;
  booking: string;
  bl: string;
  debit: number;
  credit: number;
  balance: number;
  currency: string;
  reversible: boolean;
  /** Why the row cannot be edited or deleted here (empty when it can). */
  locked: string;
  status: 'posted' | 'deleted' | 'reversal';
}

export interface DayBook {
  currency: string;
  opening: number;
  rows: DayBookRow[];
  days: Array<{ date: string; debit: number; credit: number; closing: number }>;
  debit: number;
  credit: number;
  closing: number;
}

const prevDay = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

/** Cash box movements in one currency (all its cash boxes, or one), with opening and running balance. */
export function treasuryDayBook(db: ShipERPDatabase, f: { currency: string; acct?: string; from?: string; to?: string; branch?: string; history?: boolean }): DayBook {
  const boxes = (db.acct || []).filter((a) => isCashBox(a) && a.currency === f.currency && (!f.acct || a.id === f.acct));
  const boxIds = new Set(boxes.map((b) => b.id));
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const entries = new Map((db.journals || []).map((j) => [j.id, j]));
  const refNo = new Map((db.refs || []).map((r) => [r.id, r.no]));
  const bookingNo = new Map((db.bookings || []).map((b) => [b.id, b.no]));
  const blNo = new Map((db.bls || []).map((b) => [b.id, b.no]));

  let opening = 0;
  for (const b of boxes) {
    const bal = accountBalance(db, b, { to: f.from ? prevDay(f.from) : '0000-00-00', branch: f.branch });
    opening += f.from ? bal.closingFc : bal.openingFc;
  }

  // Rows edited or deleted in the day book are reversed on their own date: the pair nets to zero that day and is hidden unless history is asked for.
  const hidden = f.history ? new Set<string>() : sameDayReversals(db);
  const ps = postings(db, { acct: [...boxIds], from: f.from || undefined, to: f.to || undefined, branch: f.branch }).filter((p) => !p.entry_id || !hidden.has(p.entry_id));
  if (f.history) {
    // Show each reversal right under the row it reverses when both fall on the same day.
    const pos = new Map<string, number>();
    ps.forEach((p, i) => p.entry_id && !pos.has(p.entry_id) && pos.set(p.entry_id, i));
    const key = (p: (typeof ps)[number], i: number) => {
      const j = p.entry_id ? entries.get(p.entry_id) : undefined;
      const o = j?.reversal_of ? entries.get(j.reversal_of) : undefined;
      return o && o.date === j!.date && pos.has(o.id) ? pos.get(o.id)! + 0.5 : i;
    };
    const keyed = ps.map((p, i) => ({ p, k: key(p, i) }));
    keyed.sort((a, b) => a.k - b.k);
    ps.splice(0, ps.length, ...keyed.map((x) => x.p));
  }
  let bal = opening;
  const rows: DayBookRow[] = ps.map((p) => {
    const j = p.entry_id ? entries.get(p.entry_id) : undefined;
    const others = (j?.lines || []).filter((l) => !boxIds.has(l.acct));
    const main = others.slice().sort((a, b) => toMinor(b.debit) + toMinor(b.credit) - (toMinor(a.debit) + toMinor(a.credit)))[0];
    const cAcc = main ? accById.get(main.acct) : undefined;
    const parties = [...(j?.parties || []), ...(j?.lines || []).filter((l) => l.party_kind).map((l) => ({ kind: l.party_kind!, id: l.party_id || '', name: l.party_name || '' }))];
    if (!j && p.party_kind) parties.push({ kind: p.party_kind, id: p.party_id || '', name: p.party_name || '' });
    const nameOf = (kinds: PartyKind[]) => [...new Set(parties.filter((x) => kinds.includes(x.kind)).map((x) => x.name))].join(', ');
    bal += p.fc;
    return {
      id: p.id,
      entry_id: p.entry_id,
      no: p.no,
      date: p.date,
      source: p.source,
      box: accById.get(p.acct)?.name || '',
      employee: nameOf(['employee']),
      party: nameOf(['client', 'agent']),
      vendor: nameOf(['vendor']),
      account: cAcc ? `${cAcc.code ? cAcc.code + ' ' : ''}${cAcc.name}` : '',
      account_type: cAcc ? accountTypeMeta(normalizeAccountType(cAcc.type, cAcc)).label : '',
      description: p.memo || j?.memo || '',
      reference: (p.ref_id || j?.ref_id) ? refNo.get((p.ref_id || j?.ref_id)!) || '' : '',
      booking: j?.booking_id ? bookingNo.get(j.booking_id) || '' : '',
      bl: j?.bl_id ? blNo.get(j.bl_id) || '' : '',
      debit: p.fc > 0 ? p.fc : 0,
      credit: p.fc < 0 ? -p.fc : 0,
      balance: bal,
      currency: f.currency,
      reversible: !!j && j.source === 'treasury' && j.status === 'posted',
      locked: j ? treasuryRowBlocker(j) : 'Opening balance',
      status: j?.status === 'reversed' ? 'deleted' : j?.source === 'reversal' ? 'reversal' : 'posted',
    };
  });

  const byDay = new Map<string, { debit: number; credit: number; closing: number }>();
  for (const r of rows) {
    const d = byDay.get(r.date) || { debit: 0, credit: 0, closing: 0 };
    d.debit += r.debit;
    d.credit += r.credit;
    d.closing = r.balance;
    byDay.set(r.date, d);
  }
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);
  return { currency: f.currency, opening, rows, days: [...byDay].map(([date, d]) => ({ date, ...d })), debit, credit, closing: opening + debit - credit };
}

/** Ids of entries reversed on their own date, and of those reversals. */
function sameDayReversals(db: ShipERPDatabase): Set<string> {
  const byId = new Map((db.journals || []).map((j) => [j.id, j]));
  const out = new Set<string>();
  for (const j of db.journals || []) {
    if (!j.reversal_of) continue;
    const o = byId.get(j.reversal_of);
    if (o && o.date === j.date) {
      out.add(o.id);
      out.add(j.id);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ edit and delete */

const SOURCE_SCREEN: Record<string, string> = {
  receipt: 'Receipts',
  bill_payment: 'Bills & payments',
  custody: 'Employee custodies',
  cheque: 'Cheques',
  bank: 'Banking',
  invoice: 'Invoices',
  bill: 'Bills & payments',
  debit_note: 'Debit notes',
  credit_note: 'Credit notes',
  manual: 'Journal entries',
  asset: 'Fixed assets',
  depreciation: 'Fixed assets',
};

/** Empty when a day book row may be edited or deleted; otherwise the reason. */
export function treasuryRowBlocker(j: JournalEntry): string {
  if (j.source === 'reversal') return 'This is a reversal entry.';
  if (j.status !== 'posted') return `${j.no} is already reversed.`;
  if (j.source !== 'treasury') return `Posted from ${SOURCE_SCREEN[j.source] || j.source}: change it in that screen so its documents stay right.`;
  if (j.lines.some((l) => l.rec)) return `${j.no} has bank-reconciled lines.`;
  return '';
}

const findTreasuryEntry = (db: ShipERPDatabase, entryId: string): JournalEntry => {
  const j = (db.journals || []).find((x) => x.id === entryId);
  if (!j) throw new LedgerError('Row not found.');
  const why = treasuryRowBlocker(j);
  if (why) throw new LedgerError(why);
  return j;
};

/** The row's values, to load into the editor. */
export function treasuryRowInput(db: ShipERPDatabase, entryId: string): TreasuryRowInput {
  const j = (db.journals || []).find((x) => x.id === entryId);
  if (!j) throw new LedgerError('Row not found.');
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const boxLine = j.lines.find((l) => { const a = accById.get(l.acct); return !!a && isCashBox(a); });
  if (!boxLine) throw new LedgerError('The row has no cash box line.');
  const other = j.lines.find((l) => l !== boxLine);
  const named = [...(j.parties || [])];
  if (!named.length && other?.party_kind) named.push({ kind: other.party_kind, id: other.party_id || '', name: other.party_name || '' });
  const dr = toMinor(boxLine.debit);
  const amt = fromMinor(dr > 0 ? dr : toMinor(boxLine.credit));
  return {
    date: j.date,
    acct: boxLine.acct,
    employee: named.find((p) => p.kind === 'employee'),
    party: named.find((p) => p.kind === 'client' || p.kind === 'agent'),
    vendor: named.find((p) => p.kind === 'vendor'),
    counter: other?.acct,
    description: boxLine.memo || j.memo,
    ref_id: j.ref_id,
    booking_id: j.booking_id,
    bl_id: j.bl_id,
    debit: dr > 0 ? amt : '',
    credit: dr > 0 ? '' : amt,
    branch_id: j.branch_id,
  };
}

/**
 * Edits a day book row: the old entry is reversed on its own date and the corrected one posted,
 * so the ledger keeps a full trail while the day book shows a single, corrected row.
 */
export function editTreasuryRow(db: ShipERPDatabase, entryId: string, r: TreasuryRowInput, user: string): { db: ShipERPDatabase; entry: JournalEntry } {
  const old = findTreasuryEntry(db, entryId);
  // Validate the new row first so a bad edit leaves the old one untouched.
  postTreasuryRow(db, r, user);
  const rev = reverseEntry(db, old.id, 'Edited in the treasury day book', user, old.date).db;
  const out = postTreasuryRow(rev, { ...r, branch_id: r.branch_id ?? old.branch_id }, user);
  out.db.audit = [{ at: new Date().toISOString(), user, action: 'treasury.edited', detail: `${old.no} replaced by ${out.entry.no}` }, ...(out.db.audit || [])].slice(0, 200);
  return out;
}

/** Deletes a day book row by reversing it on its own date (hidden from the day book unless history is shown). */
export function deleteTreasuryRow(db: ShipERPDatabase, entryId: string, reason: string, user: string): ShipERPDatabase {
  const old = findTreasuryEntry(db, entryId);
  const next = reverseEntry(db, old.id, `Deleted from the treasury day book${reason.trim() ? `: ${reason.trim()}` : ''}`, user, old.date).db;
  next.audit = [{ at: new Date().toISOString(), user, action: 'treasury.deleted', detail: `${old.no} deleted${reason.trim() ? ` (${reason.trim()})` : ''}` }, ...(next.audit || [])].slice(0, 200);
  return next;
}

/** The day book as CSV (Excel opens it directly; UTF-8 BOM for Arabic names). */
export function dayBookCsv(book: DayBook, fmtDate: (d: string) => string): string {
  const head = ['Date', 'Voucher', 'Cash box', 'Employee', 'Client / agent', 'Vendor', 'Account type', 'Account', 'Description', 'Reference', 'Booking no.', 'B/L no.', 'Debit', 'Credit', 'Balance', 'Currency'];
  const q = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const m = (n: number) => (n ? fromMinor(n) : '');
  const lines = [head.join(',')];
  lines.push(['', '', '', '', '', '', '', '', 'Opening balance', '', '', '', '', '', fromMinor(book.opening), book.currency].map(q).join(','));
  for (const r of book.rows)
    lines.push([fmtDate(r.date), r.no, r.box, r.employee, r.party, r.vendor, r.account_type, r.account, r.description, r.reference, r.booking, r.bl, m(r.debit), m(r.credit), fromMinor(r.balance), r.currency].map(q).join(','));
  lines.push(['', '', '', '', '', '', '', '', 'Totals / closing balance', '', '', '', fromMinor(book.debit), fromMinor(book.credit), fromMinor(book.closing), book.currency].map(q).join(','));
  return '﻿' + lines.join('\r\n');
}
