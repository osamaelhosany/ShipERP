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
import { LedgerError, accountBalance, accountTypeMeta, fxRate, normalizeAccountType, postEntry, postings, sysAccount } from './ledger';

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
export function treasuryDayBook(db: ShipERPDatabase, f: { currency: string; acct?: string; from?: string; to?: string; branch?: string }): DayBook {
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

  const ps = postings(db, { acct: [...boxIds], from: f.from || undefined, to: f.to || undefined, branch: f.branch });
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
