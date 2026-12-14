/**
 * Double-entry general ledger for ShipERP.
 *
 * Every financial document (invoice, receipt, debit / credit note, vendor bill, bill payment,
 * custody, treasury and bank movement) posts a balanced JournalEntry into `db.journals`.
 * Base currency is EGP: each line keeps the amount in its account currency (`amount_fc`)
 * plus the EGP debit / credit at the FX rate used, so the trial balance always balances in EGP.
 *
 * `db.txns` holds legacy single-sided movements written before the ledger existed; they are
 * still read (as debit = `in`, credit = `out`) so old balances and reconciliations keep working.
 */
import {
  AccountItem,
  ChartAccountType,
  JournalEntry,
  JournalLine,
  JournalSource,
  PartyKind,
  ShipERPDatabase,
  SystemAccountKey,
} from '../types/erp';
import { fromMinor, getRateOfForDate, toMinor } from './calculations';
import { fmtDate } from './dates';
import { ensureTaxRates } from './taxRates';

export const BASE_CCY = 'EGP';

/* ------------------------------------------------------------------ account types */

export type AccountClass = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface AccountTypeMeta {
  value: Exclude<ChartAccountType, 'bank_boxes'>;
  label: string;
  cls: AccountClass;
  /** First code of the default numbering range. */
  base: number;
  badgeClass: string;
}

/** Order follows the accounting menu: AR, AP, banks, cash boxes, expenses, fixed assets, equity, COGS, then the rest. */
export const ACCOUNT_TYPES: AccountTypeMeta[] = [
  { value: 'accounts_receivable', label: 'Accounts receivable', cls: 'asset', base: 1300, badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  { value: 'accounts_payable', label: 'Accounts payable', cls: 'liability', base: 2100, badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30' },
  { value: 'bank', label: 'Banks', cls: 'asset', base: 1200, badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  { value: 'cash', label: 'Cash boxes', cls: 'asset', base: 1100, badgeClass: 'bg-teal-500/15 text-teal-500 border-teal-500/30' },
  { value: 'expenses', label: 'Expenses', cls: 'expense', base: 6100, badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  { value: 'fixed_assets', label: 'Fixed assets', cls: 'asset', base: 1600, badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30' },
  { value: 'equities', label: 'Equity', cls: 'equity', base: 3100, badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
  { value: 'cogs', label: 'Cost of goods sold', cls: 'expense', base: 5100, badgeClass: 'bg-orange-500/15 text-orange-500 border-orange-500/30' },
  { value: 'revenue', label: 'Revenue', cls: 'revenue', base: 4100, badgeClass: 'bg-lime-500/15 text-lime-600 border-lime-500/30' },
  { value: 'liabilities', label: 'Other liabilities', cls: 'liability', base: 2200, badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
  { value: 'custody', label: 'Employee custodies', cls: 'asset', base: 1400, badgeClass: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30' },
  { value: 'current_assets', label: 'Other current assets', cls: 'asset', base: 1500, badgeClass: 'bg-slate-500/15 text-slate-400 border-slate-500/30' },
];

export type AccountTypeValue = AccountTypeMeta['value'];

const BANK_NAME_RX = /\b(bank|cib|nbe|qnb|hsbc|banque|misr|alex|adib|emirates nbd|faisal|iban)\b/i;

/** Maps legacy / unknown types to a current one. `bank_boxes` becomes bank, cash box or custody. */
export function normalizeAccountType(type: ChartAccountType | string, acc?: Partial<AccountItem>): AccountTypeValue {
  if (ACCOUNT_TYPES.some((t) => t.value === type)) return type as AccountTypeValue;
  if (type === 'bank_boxes') {
    const text = `${acc?.name || ''} ${acc?.description || ''}`;
    if (/custody/i.test(text)) return 'custody';
    if (acc?.iban || acc?.bank_name || acc?.stm_bal || BANK_NAME_RX.test(text)) return 'bank';
    return 'cash';
  }
  return 'current_assets';
}

export function accountTypeMeta(type: ChartAccountType | string, acc?: Partial<AccountItem>): AccountTypeMeta {
  const v = normalizeAccountType(type, acc);
  return ACCOUNT_TYPES.find((t) => t.value === v)!;
}

/** Assets and expenses carry a debit balance; liabilities, equity and revenue a credit balance. */
export function isDebitNormal(type: ChartAccountType | string): boolean {
  const cls = accountTypeMeta(type).cls;
  return cls === 'asset' || cls === 'expense';
}

/** Bank and cash box accounts: the ones money is received into and paid from. */
export function isMoneyAccount(acc: Pick<AccountItem, 'type'> & Partial<AccountItem>): boolean {
  const t = normalizeAccountType(acc.type, acc);
  return t === 'bank' || t === 'cash';
}

/* ------------------------------------------------------------------ FX */

export function fxRate(db: ShipERPDatabase, currency: string, date: string): number {
  if (!currency || currency.toUpperCase() === BASE_CCY) return 1;
  return getRateOfForDate(currency, date, db.rates || [], db.rate_history || []) || 0;
}

/** Converts an amount in `currency` to EGP minor units at `rate`. */
export function baseMinor(amount: string | number, rate: number | string): number {
  const r = parseFloat(String(rate)) || 0;
  return Math.round(toMinor(amount) * (r > 0 ? r : 1));
}

/* ------------------------------------------------------------------ system accounts */

interface SysDef {
  key: SystemAccountKey;
  code: string;
  name: string;
  type: AccountTypeValue;
  description: string;
}

/** Control accounts the posting engine needs. Added once to every database (matched by `sys`). */
export const SYSTEM_ACCOUNTS: SysDef[] = [
  { key: 'ar', code: '1310', name: 'Trade receivables - clients', type: 'accounts_receivable', description: 'Control account for client invoices, receipts and notes' },
  { key: 'agent_ar', code: '1320', name: 'Agents current accounts', type: 'accounts_receivable', description: 'Control account for agent invoices, settlements and notes' },
  { key: 'cheques_receivable', code: '1330', name: 'Cheques under collection', type: 'accounts_receivable', description: 'Post-dated cheques received, not yet cleared' },
  { key: 'custody', code: '1410', name: 'Employee custodies', type: 'custody', description: 'Cash advances to employees pending settlement' },
  { key: 'vat_in', code: '1510', name: 'VAT input (recoverable)', type: 'current_assets', description: 'VAT paid on vendor bills' },
  { key: 'ap', code: '2110', name: 'Trade payables - vendors', type: 'accounts_payable', description: 'Control account for vendor bills and payments' },
  { key: 'cheques_payable', code: '2120', name: 'Cheques payable', type: 'accounts_payable', description: 'Cheques issued, not yet presented' },
  { key: 'vat_out', code: '2210', name: 'VAT output payable', type: 'liabilities', description: 'VAT charged on client invoices (ETA e-invoice)' },
  { key: 'opening_equity', code: '3900', name: 'Opening balance equity', type: 'equities', description: 'Balancing account for opening balances' },
  { key: 'revenue', code: '4110', name: 'Freight & shipping revenue', type: 'revenue', description: 'Ocean freight, local charges and fees invoiced' },
  { key: 'fx', code: '4900', name: 'FX gains / losses', type: 'revenue', description: 'Realised exchange differences on settlements' },
  { key: 'cogs', code: '5110', name: 'Direct voyage costs', type: 'cogs', description: 'Terminal, stevedoring, haulage and slot costs' },
  { key: 'accum_dep', code: '1690', name: 'Accumulated depreciation', type: 'fixed_assets', description: 'Contra asset: depreciation charged to date (credit balance)' },
  { key: 'asset_disposal', code: '4910', name: 'Gain / loss on disposal of assets', type: 'revenue', description: 'Difference between disposal proceeds and net book value' },
  { key: 'depreciation', code: '6200', name: 'Depreciation expense', type: 'expenses', description: 'Periodic depreciation of fixed assets' },
  { key: 'expenses', code: '6110', name: 'General & administrative expenses', type: 'expenses', description: 'Office, salaries and general overheads' },
  { key: 'bank_charges', code: '6120', name: 'Bank charges', type: 'expenses', description: 'Bank fees and commissions' },
  { key: 'commission_payable', code: '2310', name: 'Commissions payable - employees', type: 'liabilities', description: 'Employee sales / operations commissions accrued, not yet paid' },
  { key: 'import_deposits', code: '2410', name: 'Container deposits held - import', type: 'liabilities', description: 'Refundable container guarantees received from consignees (Import department)' },
  { key: 'commission_exp', code: '6130', name: 'Sales & agency commissions', type: 'expenses', description: 'Commission expense on bookings, freight and profit' },
];

let idCounter = 0;
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  idCounter += 1;
  return `id_${Date.now().toString(36)}_${idCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Migrates legacy account types and adds any missing system control accounts.
 * Idempotent; mutates and returns `db`.
 */
export function ensureLedger(db: ShipERPDatabase): ShipERPDatabase {
  db.acct = (db.acct || []).map((a) =>
    a.type === 'bank_boxes' || !ACCOUNT_TYPES.some((t) => t.value === a.type)
      ? { ...a, type: normalizeAccountType(a.type, a) }
      : a
  );
  if (!db.journals) {
    // First run: documents created before the ledger are posted only when backfilled.
    db.journals = [];
    db.invoices = (db.invoices || []).map((i) => ({ ...i, legacy_gl: true }));
    db.bills = (db.bills || []).map((b) => ({ ...b, legacy_gl: true }));
  }
  const now = new Date().toISOString();
  for (const def of SYSTEM_ACCOUNTS) {
    if (db.acct.some((a) => a.sys === def.key)) continue;
    // Adopt an existing trade receivables / payables control account instead of duplicating it.
    const adopt =
      def.key === 'ar' || def.key === 'ap'
        ? db.acct.find(
            (a) =>
              !a.sys &&
              !a.is_group &&
              a.type === def.type &&
              (a.currency || BASE_CCY) === BASE_CCY &&
              /trade/i.test(a.name)
          )
        : undefined;
    if (adopt) {
      adopt.sys = def.key;
      continue;
    }
    // Adopt an existing account of the same code and type instead of duplicating it.
    const same = db.acct.find((a) => a.code === def.code && !a.sys);
    const code = same && same.type !== def.type ? nextAccountCode(db, def.type) : def.code;
    if (same && same.type === def.type) {
      same.sys = def.key;
      continue;
    }
    db.acct.push({
      id: newId(),
      code,
      name: def.name,
      type: def.type,
      currency: BASE_CCY,
      opening: '0.00',
      description: def.description,
      sys: def.key,
      created_at: now,
      created_by: 'system',
    });
  }
  if (!db.taxrates) db.taxrates = ensureTaxRates(db).taxrates;
  // Service items without accounts post to the default revenue / cost of services accounts: record that link.
  const rev = sysAccount(db, 'revenue')?.code;
  const cost = sysAccount(db, 'cogs')?.code;
  if (db.m?.service_items && rev && cost) {
    db.m.service_items = db.m.service_items.map((i) => (i.gl_account && i.cost_account ? i : { ...i, gl_account: i.gl_account || rev, cost_account: i.cost_account || cost }));
  }
  return db;
}

export function sysAccount(db: ShipERPDatabase, key: SystemAccountKey): AccountItem | undefined {
  return (db.acct || []).find((a) => a.sys === key);
}

/** Next free code in the type's range (e.g. banks 1200-1299). */
export function nextAccountCode(db: ShipERPDatabase, type: ChartAccountType | string): string {
  const meta = accountTypeMeta(type);
  const lo = meta.base;
  const hi = Math.floor(lo / 100) * 100 + 99;
  const used = new Set((db.acct || []).map((a) => a.code));
  for (let c = lo; c <= hi; c += 1) {
    if (!used.has(String(c))) return String(c);
  }
  let c = hi + 1;
  while (used.has(String(c))) c += 1;
  return String(c);
}

/* ------------------------------------------------------------------ building entries */

export interface LineInput {
  acct: string;
  /** Amount in the account currency (positive). */
  amount: string | number;
  side: 'debit' | 'credit';
  /** Currency of `amount`; defaults to the account currency. */
  currency?: string;
  /** EGP per unit of currency; defaults to the rate on the entry date. */
  rate?: string | number;
  /** Force the EGP amount (used for the balancing / FX difference line). */
  baseAmount?: string | number;
  party_kind?: PartyKind;
  party_id?: string;
  party_name?: string;
  memo?: string;
}

export interface EntryInput {
  date: string;
  memo: string;
  source: JournalSource;
  source_id?: string;
  source_no?: string;
  ref_id?: string;
  booking_id?: string;
  bl_id?: string;
  parties?: JournalEntry['parties'];
  branch_id?: string;
  no?: string;
  sig?: string;
  lines: LineInput[];
}

export class LedgerError extends Error {}

/* ------------------------------------------------------------------ period lock */

/** Last closed day (YYYY-MM-DD), or '' when no period is closed. */
export function lockedThrough(db: Pick<ShipERPDatabase, 'period_lock'>): string {
  return db.period_lock?.through || '';
}

/** Whether a date falls in a closed period. */
export function isLockedDate(db: Pick<ShipERPDatabase, 'period_lock'>, date: string): boolean {
  const t = lockedThrough(db);
  return !!t && !!date && date.slice(0, 10) <= t;
}

/** Throws when the date is in a closed period. */
export function assertOpenPeriod(db: Pick<ShipERPDatabase, 'period_lock'>, date: string, what = 'Posting'): void {
  if (isLockedDate(db, date))
    throw new LedgerError(`${what} dated ${fmtDate(date)} is in a closed period (books closed through ${fmtDate(lockedThrough(db))}). Use a date after the close, or ask an admin to reopen the period.`);
}

/**
 * Closes (or reopens) the books through a date. Finance and admin may move the close forward;
 * only admin may move it back (reopen). An empty date removes the lock (admin only).
 */
export function setPeriodLock(
  db: ShipERPDatabase,
  through: string,
  user: { email: string; role: string },
  note = '',
  today = new Date().toISOString().slice(0, 10)
): ShipERPDatabase {
  if (user.role !== 'admin' && user.role !== 'finance') throw new LedgerError('Only finance or admin users can close a period.');
  const cur = lockedThrough(db);
  const next = (through || '').slice(0, 10);
  if (next && !/^\d{4}-\d{2}-\d{2}$/.test(next)) throw new LedgerError('Enter a valid close date.');
  if (next && next > today) throw new LedgerError('A period can only be closed up to today.');
  if (next === cur) throw new LedgerError(cur ? `Books are already closed through ${fmtDate(cur)}.` : 'No period is closed.');
  const reopening = !next || (!!cur && next < cur);
  if (reopening && user.role !== 'admin') throw new LedgerError('Only an admin can reopen a closed period.');
  if (reopening && !note.trim()) throw new LedgerError('Give a reason for reopening the period.');
  const at = new Date().toISOString();
  const history = [...(db.period_lock?.history || [])];
  if (db.period_lock) history.unshift({ through: db.period_lock.through, by: db.period_lock.by, at: db.period_lock.at, note: db.period_lock.note });
  const out: ShipERPDatabase = { ...db, audit: [...(db.audit || [])] };
  if (next) out.period_lock = { through: next, by: user.email, at, note: note.trim() || undefined, history: history.slice(0, 50) };
  else out.period_lock = undefined;
  audit(
    out,
    reopening ? 'ledger.period_reopened' : 'ledger.period_closed',
    next ? `Books closed through ${fmtDate(next)}${cur ? ` (was ${fmtDate(cur)})` : ''}${note.trim() ? `: ${note.trim()}` : ''}` : `Period lock removed (was ${fmtDate(cur)}): ${note.trim()}`,
    user.email
  );
  return out;
}

/** Builds the lines of an entry in EGP and checks that debits equal credits. */
export function buildLines(db: ShipERPDatabase, date: string, inputs: LineInput[]): JournalLine[] {
  const lines = inputs
    .filter((l) => toMinor(l.amount) !== 0 || toMinor(l.baseAmount || 0) !== 0)
    .map((l) => {
      const acc = (db.acct || []).find((a) => a.id === l.acct);
      if (!acc) throw new LedgerError('Account not found for a journal line.');
      if (acc.is_group) throw new LedgerError(`"${acc.name}" is a group account and cannot take postings.`);
      const ccy = l.currency || acc.currency || BASE_CCY;
      const rate = l.rate !== undefined && parseFloat(String(l.rate)) > 0 ? parseFloat(String(l.rate)) : fxRate(db, ccy, date);
      if (ccy !== BASE_CCY && !(rate > 0)) throw new LedgerError(`No exchange rate for ${ccy} on ${fmtDate(date)}.`);
      const amt = Math.abs(toMinor(l.amount));
      const base = l.baseAmount !== undefined ? Math.abs(toMinor(l.baseAmount)) : baseMinor(fromMinor(amt), rate);
      const line: JournalLine = {
        id: newId(),
        acct: acc.id,
        debit: l.side === 'debit' ? fromMinor(base) : '0.00',
        credit: l.side === 'credit' ? fromMinor(base) : '0.00',
        currency: ccy,
        fx_rate: String(ccy === BASE_CCY ? 1 : rate),
        amount_fc: fromMinor(amt),
      };
      if (l.party_kind) line.party_kind = l.party_kind;
      if (l.party_id) line.party_id = l.party_id;
      if (l.party_name) line.party_name = l.party_name;
      if (l.memo) line.memo = l.memo;
      return line;
    });
  if (lines.length < 2) throw new LedgerError('A journal entry needs at least one debit and one credit line.');
  const dr = lines.reduce((s, l) => s + toMinor(l.debit), 0);
  const cr = lines.reduce((s, l) => s + toMinor(l.credit), 0);
  if (dr !== cr) throw new LedgerError(`Entry is not balanced: debit ${fromMinor(dr)} vs credit ${fromMinor(cr)} ${BASE_CCY}.`);
  if (dr === 0) throw new LedgerError('Entry amount must be greater than zero.');
  return lines;
}

/**
 * Like buildLines, but absorbs a rounding / FX difference (in EGP) into the FX gains / losses account.
 * Use for settlements where the document and the bank are in different currencies or dates.
 */
export function buildLinesWithFx(db: ShipERPDatabase, date: string, inputs: LineInput[]): JournalLine[] {
  const probe = inputs.map((l) => {
    const acc = (db.acct || []).find((a) => a.id === l.acct);
    const ccy = l.currency || acc?.currency || BASE_CCY;
    const rate = l.rate !== undefined && parseFloat(String(l.rate)) > 0 ? parseFloat(String(l.rate)) : fxRate(db, ccy, date);
    const base = l.baseAmount !== undefined ? Math.abs(toMinor(l.baseAmount)) : baseMinor(fromMinor(Math.abs(toMinor(l.amount))), rate);
    return l.side === 'debit' ? base : -base;
  });
  const diff = probe.reduce((s, n) => s + n, 0);
  if (diff === 0) return buildLines(db, date, inputs);
  const fx = sysAccount(db, 'fx');
  if (!fx) throw new LedgerError('FX gains / losses account is missing.');
  return buildLines(db, date, [
    ...inputs,
    { acct: fx.id, amount: '0', baseAmount: fromMinor(Math.abs(diff)), side: diff > 0 ? 'credit' : 'debit', currency: BASE_CCY, memo: 'FX difference' },
  ]);
}

function nextJournalNo(db: ShipERPDatabase, prefix: string, date: string): string {
  db.seq = db.seq || {};
  const year = (date || new Date().toISOString()).slice(0, 4);
  const k = `${prefix}-${year}`;
  db.seq[k] = (db.seq[k] || 0) + 1;
  return `${prefix}-${year}-${String(db.seq[k]).padStart(5, '0')}`;
}

const SOURCE_PREFIX: Record<JournalSource, string> = {
  manual: 'JV',
  invoice: 'SJ',
  receipt: 'RV',
  debit_note: 'DN',
  credit_note: 'CN',
  bill: 'PJ',
  bill_payment: 'PV',
  custody: 'CU',
  treasury: 'TV',
  bank: 'BV',
  cheque: 'CQ',
  commission: 'CM',
  asset: 'FA',
  depreciation: 'DP',
  import_deposit: 'ID',
  reversal: 'RJ',
};

function audit(db: ShipERPDatabase, action: string, detail: string, user: string) {
  db.audit = db.audit || [];
  db.audit.unshift({ at: new Date().toISOString(), user, action, detail });
  if (db.audit.length > 200) db.audit = db.audit.slice(0, 200);
}

/**
 * Posts a balanced entry. Returns a new database object (journals array replaced) and the entry.
 * Throws LedgerError when the entry is unbalanced or uses a group / missing account.
 */
export function postEntry(db: ShipERPDatabase, input: EntryInput, user: string): { db: ShipERPDatabase; entry: JournalEntry } {
  assertOpenPeriod(db, input.date);
  const lines = buildLinesWithFxIfNeeded(db, input);
  const next: ShipERPDatabase = { ...db, seq: { ...(db.seq || {}) }, audit: [...(db.audit || [])] };
  const entry: JournalEntry = {
    id: newId(),
    no: input.no || nextJournalNo(next, SOURCE_PREFIX[input.source] || 'JV', input.date),
    date: input.date,
    memo: input.memo,
    source: input.source,
    status: 'posted',
    lines,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  if (input.source_id) entry.source_id = input.source_id;
  if (input.source_no) entry.source_no = input.source_no;
  if (input.ref_id) entry.ref_id = input.ref_id;
  if (input.booking_id) entry.booking_id = input.booking_id;
  if (input.bl_id) entry.bl_id = input.bl_id;
  if (input.parties?.length) entry.parties = input.parties;
  if (input.branch_id) entry.branch_id = input.branch_id;
  if (input.sig) entry.sig = input.sig;
  next.journals = [entry, ...(db.journals || [])];
  const total = lines.reduce((s, l) => s + toMinor(l.debit), 0);
  audit(next, `ledger.${input.source}`, `${entry.no} ${input.memo} (${fromMinor(total)} ${BASE_CCY})`, user);
  return { db: next, entry };
}

function buildLinesWithFxIfNeeded(db: ShipERPDatabase, input: EntryInput) {
  return input.source === 'manual' ? buildLines(db, input.date, input.lines) : buildLinesWithFx(db, input.date, input.lines);
}

/** Posts the mirror image of an entry and marks the original as reversed. */
export function reverseEntry(
  db: ShipERPDatabase,
  entryId: string,
  reason: string,
  user: string,
  date = new Date().toISOString().slice(0, 10)
): { db: ShipERPDatabase; entry: JournalEntry } {
  const orig = (db.journals || []).find((j) => j.id === entryId);
  if (!orig) throw new LedgerError('Journal entry not found.');
  if (orig.status === 'reversed') throw new LedgerError(`${orig.no} is already reversed.`);
  if (orig.lines.some((l) => l.rec)) throw new LedgerError(`${orig.no} has reconciled bank lines and cannot be reversed.`);
  assertOpenPeriod(db, date, `Reversal of ${orig.no}`);
  const next: ShipERPDatabase = { ...db, seq: { ...(db.seq || {}) }, audit: [...(db.audit || [])] };
  const rev: JournalEntry = {
    id: newId(),
    no: nextJournalNo(next, 'RJ', date),
    date,
    memo: `Reversal of ${orig.no}: ${reason || orig.memo}`,
    source: 'reversal',
    source_id: orig.source_id,
    source_no: orig.source_no,
    ref_id: orig.ref_id,
    booking_id: orig.booking_id,
    bl_id: orig.bl_id,
    parties: orig.parties,
    branch_id: orig.branch_id,
    status: 'posted',
    reversal_of: orig.id,
    lines: orig.lines.map((l) => ({ ...l, id: newId(), debit: l.credit, credit: l.debit, cleared: undefined, rec: undefined, rec_on: undefined })),
    created_at: new Date().toISOString(),
    created_by: user,
  };
  next.journals = [
    rev,
    ...(db.journals || []).map((j) =>
      j.id === orig.id ? { ...j, status: 'reversed' as const, reversed_by: rev.id, reverse_reason: reason } : j
    ),
  ];
  audit(next, 'ledger.reversed', `${orig.no} reversed by ${rev.no}${reason ? ` (${reason})` : ''}`, user);
  return { db: next, entry: rev };
}

/** Reverses every posted entry produced by a document (e.g. when an invoice is deleted). */
export function reverseBySource(db: ShipERPDatabase, sourceId: string, reason: string, user: string): ShipERPDatabase {
  let next = db;
  for (const j of db.journals || []) {
    if (j.source_id === sourceId && j.status === 'posted' && j.source !== 'reversal') {
      next = reverseEntry(next, j.id, reason, user).db;
    }
  }
  return next;
}

/* ------------------------------------------------------------------ reading the ledger */

export interface Posting {
  id: string;
  entry_id?: string;
  no: string;
  date: string;
  memo: string;
  source: JournalSource | 'legacy';
  /** Document that produced the entry (invoice, note, bill, custody...). */
  source_id?: string;
  source_no?: string;
  acct: string;
  /** Account-currency signed amount: + debit, - credit. */
  fc: number;
  /** EGP signed amount (minor): + debit, - credit. */
  base: number;
  currency: string;
  party_kind?: PartyKind;
  party_id?: string;
  party_name?: string;
  ref_id?: string;
  branch_id?: string;
  cleared?: boolean;
  rec?: string;
  legacy?: boolean;
}

export interface PostingFilter {
  acct?: string | string[];
  from?: string;
  to?: string;
  branch?: string;
  party_kind?: PartyKind;
  party_id?: string;
}

/** All postings (journal lines + legacy cash movements), oldest first. */
export function postings(db: ShipERPDatabase, f: PostingFilter = {}): Posting[] {
  const accts = f.acct === undefined ? null : new Set(Array.isArray(f.acct) ? f.acct : [f.acct]);
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const out: Posting[] = [];
  const keep = (acct: string, date: string, branch?: string) =>
    (!accts || accts.has(acct)) &&
    (!f.from || date >= f.from) &&
    (!f.to || date <= f.to) &&
    (!f.branch || f.branch === 'all' || !branch || branch === f.branch);

  for (const j of db.journals || []) {
    for (const l of j.lines) {
      if (!keep(l.acct, j.date, j.branch_id)) continue;
      if (f.party_kind && l.party_kind !== f.party_kind) continue;
      if (f.party_id && l.party_id !== f.party_id) continue;
      const isDr = toMinor(l.debit) > 0;
      const fc = toMinor(l.amount_fc);
      out.push({
        id: l.id,
        entry_id: j.id,
        no: j.no,
        date: j.date,
        memo: l.memo || j.memo,
        source: j.source,
        source_id: j.source_id,
        source_no: j.source_no,
        acct: l.acct,
        fc: isDr ? fc : -fc,
        base: toMinor(l.debit) - toMinor(l.credit),
        currency: l.currency,
        party_kind: l.party_kind,
        party_id: l.party_id,
        party_name: l.party_name,
        ref_id: j.ref_id,
        branch_id: j.branch_id,
        cleared: l.cleared,
        rec: l.rec,
      });
    }
  }
  if (!f.party_kind && !f.party_id) {
    for (const t of db.txns || []) {
      if (!keep(t.acct, t.date, t.branch_id)) continue;
      const acc = accById.get(t.acct);
      const ccy = acc?.currency || BASE_CCY;
      const fc = toMinor(t.amount);
      const base = baseMinor(t.amount, fxRate(db, ccy, t.date));
      out.push({
        id: t.id,
        no: t.vno || '',
        date: t.date,
        memo: t.desc || t.cat || '',
        source: 'legacy',
        acct: t.acct,
        fc: t.dir === 'in' ? fc : -fc,
        base: t.dir === 'in' ? base : -base,
        currency: ccy,
        ref_id: t.ref_id,
        branch_id: t.branch_id,
        cleared: t.cleared,
        rec: t.rec,
        legacy: true,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
}

export interface AccountBalance {
  /** Opening balance in the account currency (minor, natural sign: + = normal side). */
  openingFc: number;
  debitFc: number;
  creditFc: number;
  debitBase: number;
  creditBase: number;
  /** Closing in account currency, natural sign. */
  closingFc: number;
  /** Closing in EGP, natural sign (opening converted at the current rate). */
  closingBase: number;
  count: number;
}

/** Balance of one account. Natural sign: positive means a debit balance for assets / expenses, credit for the rest. */
export function accountBalance(db: ShipERPDatabase, acc: AccountItem, f: Omit<PostingFilter, 'acct'> = {}): AccountBalance {
  const ids = [acc.id, ...descendantIds(db, acc.id)];
  const ps = postings(db, { ...f, acct: ids });
  const dn = isDebitNormal(acc.type);
  const accs = (db.acct || []).filter((a) => ids.includes(a.id));
  // Opening: own opening plus children's openings (children in other currencies converted to the parent currency via EGP).
  const today = new Date().toISOString().slice(0, 10);
  const ownRate = fxRate(db, acc.currency, today) || 1;
  let openingFc = 0;
  let openingBase = 0;
  for (const a of accs) {
    const ob = baseMinor(a.opening || '0', fxRate(db, a.currency, today) || 1);
    openingBase += ob;
    openingFc += a.currency === acc.currency ? toMinor(a.opening || '0') : Math.round(ob / ownRate);
  }
  let debitFc = 0;
  let creditFc = 0;
  let debitBase = 0;
  let creditBase = 0;
  for (const p of ps) {
    const fc = p.currency === acc.currency ? p.fc : Math.round(p.base / ownRate);
    if (fc > 0) debitFc += fc;
    else creditFc -= fc;
    if (p.base > 0) debitBase += p.base;
    else creditBase -= p.base;
  }
  const sign = dn ? 1 : -1;
  return {
    openingFc,
    debitFc,
    creditFc,
    debitBase,
    creditBase,
    closingFc: openingFc + sign * (debitFc - creditFc),
    closingBase: openingBase + sign * (debitBase - creditBase),
    count: ps.length,
  };
}

export function childAccounts(db: ShipERPDatabase, parentId: string): AccountItem[] {
  return (db.acct || []).filter((a) => a.parent_id === parentId);
}

export function descendantIds(db: ShipERPDatabase, parentId: string, seen = new Set<string>()): string[] {
  const out: string[] = [];
  for (const c of childAccounts(db, parentId)) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c.id, ...descendantIds(db, c.id, seen));
  }
  return out;
}

/** Accounts ordered as a tree (parents before children) with their depth. */
export function accountTree(accounts: AccountItem[]): Array<{ acc: AccountItem; depth: number }> {
  const byParent = new Map<string, AccountItem[]>();
  const ids = new Set(accounts.map((a) => a.id));
  for (const a of accounts) {
    const p = a.parent_id && ids.has(a.parent_id) ? a.parent_id : '';
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p)!.push(a);
  }
  const sortFn = (a: AccountItem, b: AccountItem) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }) || a.name.localeCompare(b.name);
  const out: Array<{ acc: AccountItem; depth: number }> = [];
  const seen = new Set<string>();
  const walk = (pid: string, depth: number) => {
    for (const a of (byParent.get(pid) || []).sort(sortFn)) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      out.push({ acc: a, depth });
      walk(a.id, depth + 1);
    }
  };
  walk('', 0);
  return out;
}

/** Reasons an account cannot be deleted (empty = safe to delete). */
export function accountDeleteBlockers(db: ShipERPDatabase, acc: AccountItem): string[] {
  const reasons: string[] = [];
  const kids = childAccounts(db, acc.id).length;
  if (kids) reasons.push(`${kids} sub-account${kids > 1 ? 's' : ''}`);
  const lines = (db.journals || []).reduce((n, j) => n + j.lines.filter((l) => l.acct === acc.id).length, 0);
  if (lines) reasons.push(`${lines} journal posting${lines > 1 ? 's' : ''}`);
  const legacy = (db.txns || []).filter((t) => t.acct === acc.id).length;
  if (legacy) reasons.push(`${legacy} legacy transaction${legacy > 1 ? 's' : ''}`);
  const bills = (db.bills || []).filter((b) => b.account_id === acc.id || b.paid_account_id === acc.id).length;
  if (bills) reasons.push(`${bills} vendor bill${bills > 1 ? 's' : ''}`);
  const items = serviceItemsUsing(db, acc).length;
  if (items) reasons.push(`${items} service item${items > 1 ? 's' : ''}`);
  if (acc.sys) reasons.push('it is a system control account');
  return reasons;
}

/** Service items whose revenue or cost account is this account (linked by account code). */
export function serviceItemsUsing(db: ShipERPDatabase, acc: AccountItem): Array<{ id: string; name: string; side: 'revenue' | 'cost' }> {
  if (!acc.code) return [];
  const out: Array<{ id: string; name: string; side: 'revenue' | 'cost' }> = [];
  for (const i of (db.m?.service_items || []) as Array<Record<string, unknown>>) {
    if (String(i.gl_account || '') === acc.code) out.push({ id: String(i.id), name: String(i.name || i.id), side: 'revenue' });
    if (String(i.cost_account || '') === acc.code) out.push({ id: String(i.id), name: String(i.name || i.id), side: 'cost' });
  }
  return out;
}

/** Adds a postable account (e.g. from the service item form). Code is the next free one for the type, or the parent's range. */
export function createAccount(db: ShipERPDatabase, input: { name: string; type: ChartAccountType; parent_id?: string; currency?: string; description?: string }, user: string): { db: ShipERPDatabase; acc: AccountItem } {
  const name = input.name.trim();
  if (!name) throw new LedgerError('Enter the account name.');
  if ((db.acct || []).some((a) => a.name.trim().toLowerCase() === name.toLowerCase() && normalizeAccountType(a.type, a) === input.type))
    throw new LedgerError(`An account named "${name}" already exists.`);
  const parent = input.parent_id ? (db.acct || []).find((a) => a.id === input.parent_id) : undefined;
  let code = nextAccountCode(db, input.type);
  if (parent?.code && /^\d+$/.test(parent.code)) {
    const used = new Set((db.acct || []).map((a) => a.code));
    const base = Number(parent.code);
    for (let c = base + 1; c < base + 100; c += 1) if (!used.has(String(c))) { code = String(c); break; }
  }
  const now = new Date().toISOString();
  const acc: AccountItem = { id: newId(), code, name, type: input.type, parent_id: parent?.id, currency: input.currency || BASE_CCY, opening: '0.00', description: input.description, active: true, created_at: now, created_by: user };
  return {
    db: { ...db, acct: [...(db.acct || []), acc], audit: [{ at: now, user, action: 'accounting.account_created', detail: `${code} ${name} (${accountTypeMeta(input.type).label})` }, ...(db.audit || [])].slice(0, 200) },
    acc,
  };
}

/** Keep service item links when an account code changes. */
export function relinkServiceItems(db: ShipERPDatabase, oldCode: string, newCode: string): ShipERPDatabase {
  if (!oldCode || oldCode === newCode || !db.m?.service_items) return db;
  const items = (db.m.service_items as Array<Record<string, unknown>>).map((i) => ({
    ...i,
    gl_account: i.gl_account === oldCode ? newCode : i.gl_account,
    cost_account: i.cost_account === oldCode ? newCode : i.cost_account,
  }));
  return { ...db, m: { ...db.m, service_items: items as unknown as typeof db.m.service_items } };
}

/** Would setting `parentId` as the parent of `accId` create a loop? */
export function createsCycle(db: ShipERPDatabase, accId: string, parentId?: string): boolean {
  if (!parentId) return false;
  if (parentId === accId) return true;
  return descendantIds(db, accId).includes(parentId);
}

export interface TrialRow {
  acc: AccountItem;
  type: AccountTypeValue;
  cls: AccountClass;
  debit: number;
  credit: number;
}

/** Trial balance in EGP (minor), one row per postable account, openings included. */
export function trialBalance(db: ShipERPDatabase, f: Omit<PostingFilter, 'acct'> = {}): { rows: TrialRow[]; debit: number; credit: number } {
  const today = new Date().toISOString().slice(0, 10);
  const all = postings(db, f);
  const rows: TrialRow[] = [];
  for (const acc of db.acct || []) {
    const t = normalizeAccountType(acc.type, acc);
    const dn = isDebitNormal(t);
    const openingBase = baseMinor(acc.opening || '0', fxRate(db, acc.currency, today) || 1) * (dn ? 1 : -1);
    const net = openingBase + all.filter((p) => p.acct === acc.id).reduce((s, p) => s + p.base, 0);
    if (net === 0 && acc.is_group) continue;
    rows.push({ acc, type: t, cls: accountTypeMeta(t).cls, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 });
  }
  rows.sort((a, b) => (a.acc.code || '').localeCompare(b.acc.code || '', undefined, { numeric: true }));
  return {
    rows,
    debit: rows.reduce((s, r) => s + r.debit, 0),
    credit: rows.reduce((s, r) => s + r.credit, 0),
  };
}

export function fmtMoney(minor: number): string {
  const neg = minor < 0;
  const s = fromMinor(Math.abs(minor));
  const [i, d] = s.split('.');
  return `${neg ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`;
}
