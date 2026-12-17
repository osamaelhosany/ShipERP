/**
 * Employee custodies (cash advances).
 *
 * Issue       Dr Employee custodies (employee)   Cr bank / cash
 * Expense     Dr expense account (+ VAT input)    Cr Employee custodies
 * Return      Dr bank / cash                      Cr Employee custodies
 */
import { Custody, CustodySettlement, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { BASE_CCY, LedgerError, LineInput, fxRate, newId, postEntry, reverseEntry, sysAccount } from './ledger';

export function custodyAccount(db: ShipERPDatabase) {
  const a = sysAccount(db, 'custody');
  if (!a) throw new LedgerError('Employee custodies account is missing.');
  return a;
}

export function custodySettled(c: Custody): number {
  const live = c.settlements.filter((s) => !s.void);
  const used = live.filter((s) => s.kind !== 'excess').reduce((n, s) => n + toMinor(s.amount) + toMinor(s.tax || 0), 0);
  const excess = live.filter((s) => s.kind === 'excess').reduce((n, s) => n + toMinor(s.amount), 0);
  return used - excess;
}

export function custodyOpen(c: Custody): number {
  return c.status === 'void' ? 0 : toMinor(c.amount) - custodySettled(c);
}

export function isCustodyDue(c: Custody, asOf: string): boolean {
  return custodyOpen(c) > 0 && !!c.due_date && c.due_date < asOf;
}

export interface IssueInput {
  date: string;
  emp_id: string;
  emp_name: string;
  purpose: string;
  acct: string;
  amount: string;
  due_date?: string;
  ref_id?: string;
  branch_id?: string;
}

export function issueCustody(db: ShipERPDatabase, input: IssueInput, user: string): { db: ShipERPDatabase; custody: Custody } {
  if (!input.emp_id) throw new LedgerError('Choose the employee.');
  if (!input.purpose.trim()) throw new LedgerError('Enter the purpose of the custody.');
  const acc = (db.acct || []).find((a) => a.id === input.acct);
  if (!acc) throw new LedgerError('Choose the bank or cash account paying the custody.');
  if (toMinor(input.amount) <= 0) throw new LedgerError('Amount must be greater than zero.');
  const rate = fxRate(db, acc.currency, input.date);
  if (!(rate > 0)) throw new LedgerError(`No exchange rate for ${acc.currency}.`);
  const id = newId();
  const party = { party_kind: 'employee' as const, party_id: input.emp_id, party_name: input.emp_name };
  const { db: next, entry } = postEntry(
    db,
    {
      date: input.date,
      memo: `Custody to ${input.emp_name}: ${input.purpose}`,
      source: 'custody',
      source_id: id,
      ref_id: input.ref_id,
      branch_id: input.branch_id,
      lines: [
        { acct: custodyAccount(db).id, amount: input.amount, currency: acc.currency, rate, side: 'debit', ...party },
        { acct: acc.id, amount: input.amount, rate, side: 'credit', memo: `Custody ${input.emp_name}` },
      ],
    },
    user
  );
  const custody: Custody = {
    id,
    no: entry.no,
    date: input.date,
    emp_id: input.emp_id,
    emp_name: input.emp_name,
    purpose: input.purpose.trim(),
    ref_id: input.ref_id,
    acct: acc.id,
    currency: acc.currency,
    amount: fromMinor(toMinor(input.amount)),
    rate: String(rate),
    due_date: input.due_date,
    settlements: [],
    journal_id: entry.id,
    status: 'open',
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  next.journals = next.journals!.map((j) => (j.id === entry.id ? { ...j, source_no: custody.no } : j));
  return { db: { ...next, custodies: [custody, ...(db.custodies || [])] }, custody };
}

export interface SettleInput {
  date: string;
  kind: 'expense' | 'return';
  acct: string;
  amount: string;
  tax?: string;
  desc: string;
  receipt_no?: string;
}

export function settleCustody(db: ShipERPDatabase, custodyId: string, input: SettleInput, user: string): ShipERPDatabase {
  const c = (db.custodies || []).find((x) => x.id === custodyId);
  if (!c || c.status === 'void') throw new LedgerError('Custody not found.');
  const amt = toMinor(input.amount);
  const tax = toMinor(input.tax || 0);
  if (amt <= 0) throw new LedgerError('Amount must be greater than zero.');
  if (amt + tax > custodyOpen(c)) throw new LedgerError(`More than the open custody balance (${fromMinor(custodyOpen(c))} ${c.currency}).`);
  const target = (db.acct || []).find((a) => a.id === input.acct);
  if (!target) throw new LedgerError(input.kind === 'expense' ? 'Choose the expense account.' : 'Choose the account receiving the cash.');
  if (input.kind === 'return' && target.currency !== c.currency) throw new LedgerError(`Return the cash into a ${c.currency} account.`);
  const rate = parseFloat(c.rate) || fxRate(db, c.currency, input.date) || 1;
  const memo = input.kind === 'expense' ? `${input.desc}${input.receipt_no ? ` (receipt ${input.receipt_no})` : ''}` : `Cash returned by ${c.emp_name}`;
  const lines: LineInput[] = [{ acct: target.id, amount: fromMinor(amt), currency: c.currency, rate, side: 'debit', memo }];
  if (tax) {
    const vat = sysAccount(db, 'vat_in');
    if (!vat) throw new LedgerError('VAT input account is missing.');
    lines.push({ acct: vat.id, amount: fromMinor(tax), currency: c.currency, rate, side: 'debit', memo: `VAT ${memo}` });
  }
  lines.push({ acct: custodyAccount(db).id, amount: fromMinor(amt + tax), currency: c.currency, rate, side: 'credit', party_kind: 'employee', party_id: c.emp_id, party_name: c.emp_name, memo });
  const { db: next, entry } = postEntry(db, { date: input.date, memo: `Custody ${c.no} ${input.kind === 'expense' ? 'expense' : 'return'}: ${memo}`, source: 'custody', source_id: c.id, source_no: c.no, ref_id: c.ref_id, branch_id: c.branch_id, lines }, user);
  const s: CustodySettlement = { id: newId(), date: input.date, kind: input.kind, acct: target.id, amount: fromMinor(amt), tax: tax ? fromMinor(tax) : undefined, desc: input.desc || memo, receipt_no: input.receipt_no, journal_id: entry.id, by: user };
  const custodies = (next.custodies || []).map((x) => {
    if (x.id !== c.id) return x;
    const upd = { ...x, settlements: [...x.settlements, s] };
    return { ...upd, status: custodyOpen(upd) <= 0 ? ('settled' as const) : ('open' as const) };
  });
  return { ...next, custodies };
}

export function voidSettlement(db: ShipERPDatabase, custodyId: string, settlementId: string, reason: string, user: string): ShipERPDatabase {
  if (!String(reason || '').trim()) throw new LedgerError('Enter the reason for voiding.');
  const c = (db.custodies || []).find((x) => x.id === custodyId);
  const s = c?.settlements.find((x) => x.id === settlementId);
  if (!c || !s || s.void) throw new LedgerError('Settlement not found.');
  let next = db;
  if (s.journal_id) next = reverseEntry(next, s.journal_id, reason || 'Settlement voided', user).db;
  return {
    ...next,
    custodies: (next.custodies || []).map((x) => {
      if (x.id !== c.id) return x;
      // One settlement entry can carry several receipts plus the excess / returned cash: void them together.
      const upd = { ...x, settlements: x.settlements.map((y) => (y.id === s.id || (s.journal_id && y.journal_id === s.journal_id) ? { ...y, void: true } : y)) };
      return { ...upd, status: custodyOpen(upd) <= 0 ? ('settled' as const) : ('open' as const) };
    }),
  };
}

export function voidCustody(db: ShipERPDatabase, custodyId: string, reason: string, user: string): ShipERPDatabase {
  if (!String(reason || '').trim()) throw new LedgerError('Enter the reason for voiding.');
  const c = (db.custodies || []).find((x) => x.id === custodyId);
  if (!c || c.status === 'void') throw new LedgerError('Custody not found.');
  if (c.settlements.some((s) => !s.void)) throw new LedgerError('Void its settlements first.');
  let next = db;
  if (c.journal_id) next = reverseEntry(next, c.journal_id, reason || 'Custody voided', user).db;
  return { ...next, custodies: (next.custodies || []).map((x) => (x.id === c.id ? { ...x, status: 'void' as const, void_reason: reason } : x)) };
}

/** Open custody per employee and currency. */
export function custodyByEmployee(db: ShipERPDatabase, asOf: string) {
  const m = new Map<string, { emp_id: string; emp_name: string; currency: string; open: number; due: number; count: number }>();
  for (const c of db.custodies || []) {
    const open = custodyOpen(c);
    if (open <= 0 || c.date > asOf) continue;
    const k = `${c.emp_id}|${c.currency}`;
    const r = m.get(k) || { emp_id: c.emp_id, emp_name: c.emp_name, currency: c.currency, open: 0, due: 0, count: 0 };
    r.open += open;
    if (isCustodyDue(c, asOf)) r.due += open;
    r.count += 1;
    m.set(k, r);
  }
  return [...m.values()].sort((a, b) => b.due - a.due || a.emp_name.localeCompare(b.emp_name));
}

export const CUSTODY_BASE = BASE_CCY;

export interface SettlementExpense {
  acct: string;
  amount: string;
  tax?: string;
  desc: string;
  receipt_no?: string;
}

export interface FullSettleInput {
  date: string;
  expenses: SettlementExpense[];
  /** Cash box or bank used for the difference: pays the employee the excess, or receives the unspent rest. */
  money_acct?: string;
  /** Close the custody: return any unspent rest. When false, the rest stays open on the custody. */
  close: boolean;
}

/**
 * Settles a custody with its expense receipts in one entry.
 * Expenses above the open balance are paid to the employee from `money_acct`;
 * when closing, the unspent rest is returned into `money_acct`.
 */
export function settleCustodyFull(db: ShipERPDatabase, custodyId: string, input: FullSettleInput, user: string): { db: ShipERPDatabase; excess: number; returned: number } {
  const c = (db.custodies || []).find((x) => x.id === custodyId);
  if (!c || c.status !== 'open') throw new LedgerError('Custody not found or already settled.');
  const open = custodyOpen(c);
  const exps = input.expenses.filter((e) => toMinor(e.amount) > 0 || toMinor(e.tax || 0) > 0);
  for (const e of exps) if (!(db.acct || []).some((a) => a.id === e.acct)) throw new LedgerError('Choose an expense account for every receipt.');
  const spent = exps.reduce((s, e) => s + toMinor(e.amount) + toMinor(e.tax || 0), 0);
  const excess = Math.max(0, spent - open);
  const rest = input.close ? Math.max(0, open - spent) : 0;
  if (!spent && !rest) throw new LedgerError('Add the expense receipts, or close the custody to return the cash.');
  const money = input.money_acct ? (db.acct || []).find((a) => a.id === input.money_acct) : undefined;
  if ((excess || rest) && !money) throw new LedgerError(excess ? 'Choose the cash box or bank paying the employee the difference.' : 'Choose the cash box or bank receiving the returned cash.');
  const rate = parseFloat(c.rate) || fxRate(db, c.currency, input.date) || 1;
  const party = { party_kind: 'employee' as const, party_id: c.emp_id, party_name: c.emp_name };
  const lines: LineInput[] = [];
  const vat = sysAccount(db, 'vat_in');
  for (const e of exps) {
    const memo = `${e.desc || 'Expense'}${e.receipt_no ? ` (receipt ${e.receipt_no})` : ''}`;
    if (toMinor(e.amount)) lines.push({ acct: e.acct, amount: e.amount, currency: c.currency, rate, side: 'debit', memo });
    if (toMinor(e.tax || 0)) {
      if (!vat) throw new LedgerError('VAT input account is missing.');
      lines.push({ acct: vat.id, amount: e.tax!, currency: c.currency, rate, side: 'debit', memo: `VAT ${memo}` });
    }
  }
  const toCustody = Math.min(spent, open) + rest;
  if (toCustody) lines.push({ acct: custodyAccount(db).id, amount: fromMinor(toCustody), currency: c.currency, rate, side: 'credit', ...party, memo: `Settlement ${c.no}` });
  const conv = (minor: number) => (money!.currency === c.currency ? fromMinor(minor) : fromMinor(Math.round((minor * rate) / (fxRate(db, money!.currency, input.date) || 1))));
  if (excess) lines.push({ acct: money!.id, amount: conv(excess), side: 'credit', memo: `Excess paid to ${c.emp_name}` });
  if (rest) lines.push({ acct: money!.id, amount: conv(rest), side: 'debit', memo: `Unspent cash returned by ${c.emp_name}` });
  const { db: next, entry } = postEntry(db, { date: input.date, memo: `Custody ${c.no} settlement - ${c.emp_name}`, source: 'custody', source_id: c.id, source_no: c.no, ref_id: c.ref_id, branch_id: c.branch_id, lines }, user);
  const settlements: CustodySettlement[] = exps.map((e) => ({ id: newId(), date: input.date, kind: 'expense', acct: e.acct, amount: fromMinor(toMinor(e.amount)), tax: toMinor(e.tax || 0) ? fromMinor(toMinor(e.tax)) : undefined, desc: e.desc, receipt_no: e.receipt_no, journal_id: entry.id, by: user }));
  if (rest) settlements.push({ id: newId(), date: input.date, kind: 'return', acct: money!.id, amount: fromMinor(rest), desc: 'Unspent cash returned', journal_id: entry.id, by: user });
  if (excess) settlements.push({ id: newId(), date: input.date, kind: 'excess', acct: money!.id, amount: fromMinor(excess), desc: 'Excess spent, paid to employee', journal_id: entry.id, by: user });
  const custodies = (next.custodies || []).map((x) => {
    if (x.id !== c.id) return x;
    const upd = { ...x, settlements: [...x.settlements, ...settlements] };
    return { ...upd, status: input.close || custodyOpen(upd) <= 0 ? ('settled' as const) : ('open' as const) };
  });
  return { db: { ...next, custodies }, excess, returned: rest };
}
