/**
 * Financial statements built from the general ledger.
 *
 * Profit & loss: postings to revenue, cost of sales and expense accounts in the period.
 * Balance sheet: opening balances plus all postings up to the report date for asset,
 * liability and equity accounts, with earnings closed into equity (retained earnings before
 * the period + profit for the period). Because every journal entry balances, assets equal
 * liabilities plus equity; any difference comes from unbalanced opening balances or legacy
 * single-sided movements and is shown, not hidden.
 */
import { AccountItem, ShipERPDatabase } from '../types/erp';
import {
  AccountClass,
  AccountTypeValue,
  accountTypeMeta,
  baseMinor,
  fxRate,
  isDebitNormal,
  normalizeAccountType,
  postings,
} from './ledger';
import { toMinor } from './calculations';

export interface StatementLine {
  acc: AccountItem;
  type: AccountTypeValue;
  cls: AccountClass;
  /** EGP minor units, natural sign (positive = normal balance for the account class). */
  amount: number;
}

export interface StatementSection {
  key: string;
  label: string;
  lines: StatementLine[];
  total: number;
}

export interface ProfitAndLoss {
  revenue: StatementSection;
  costOfSales: StatementSection;
  grossProfit: number;
  expenses: StatementSection;
  operatingProfit: number;
  /** FX differences and gains / losses on disposal (revenue-class system accounts). */
  otherIncome: StatementSection;
  /** Profit before tax, as booked in the ledger. */
  netProfit: number;
}

export interface BalanceSheet {
  asOf: string;
  assets: StatementSection[];
  totalAssets: number;
  liabilities: StatementSection[];
  totalLiabilities: number;
  equity: StatementSection;
  /** Earnings of earlier periods not yet closed to an equity account (P&L openings included). */
  retainedEarnings: number;
  /** Profit for the reporting period (from `from` to `asOf`). */
  currentProfit: number;
  totalEquity: number;
  /** Assets - (liabilities + equity). Zero when openings and legacy movements balance. */
  difference: number;
}

export interface StatementOptions {
  from?: string;
  to?: string;
  /** Branch scope: postings without a branch are always kept. */
  branchOk?: (branchId?: string) => boolean;
  /** Date used to convert foreign-currency opening balances (defaults to today, like the trial balance). */
  today?: string;
}

const OTHER_INCOME_SYS = new Set(['fx', 'asset_disposal']);

function netByAccount(db: ShipERPDatabase, opt: { from?: string; to?: string; branchOk?: (b?: string) => boolean }): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of postings(db, { from: opt.from || undefined, to: opt.to || undefined })) {
    if (opt.branchOk && !opt.branchOk(p.branch_id)) continue;
    m.set(p.acct, (m.get(p.acct) || 0) + p.base);
  }
  return m;
}

/** Opening balance in EGP, signed debit-positive. */
function openingSigned(db: ShipERPDatabase, acc: AccountItem, today: string): number {
  const t = normalizeAccountType(acc.type, acc);
  const ob = baseMinor(acc.opening || '0', fxRate(db, acc.currency, today) || 1);
  return isDebitNormal(t) ? ob : -ob;
}

function line(acc: AccountItem, debitSigned: number): StatementLine {
  const type = normalizeAccountType(acc.type, acc);
  const cls = accountTypeMeta(type).cls;
  return { acc, type, cls, amount: isDebitNormal(type) ? debitSigned : -debitSigned };
}

const byCode = (a: StatementLine, b: StatementLine) => (a.acc.code || '').localeCompare(b.acc.code || '', undefined, { numeric: true });

function section(key: string, label: string, lines: StatementLine[]): StatementSection {
  const ls = lines.filter((l) => l.amount !== 0).sort(byCode);
  return { key, label, lines: ls, total: ls.reduce((s, l) => s + l.amount, 0) };
}

/** Profit & loss for the period, from revenue / COGS / expense postings. */
export function profitAndLoss(db: ShipERPDatabase, opt: StatementOptions = {}): ProfitAndLoss {
  const net = netByAccount(db, opt);
  const rev: StatementLine[] = [];
  const other: StatementLine[] = [];
  const cogs: StatementLine[] = [];
  const exp: StatementLine[] = [];
  for (const acc of db.acct || []) {
    const n = net.get(acc.id) || 0;
    if (!n) continue;
    const l = line(acc, n);
    if (l.cls === 'revenue') (acc.sys && OTHER_INCOME_SYS.has(acc.sys) ? other : rev).push(l);
    else if (l.cls === 'expense') (l.type === 'cogs' ? cogs : exp).push(l);
  }
  const revenue = section('revenue', 'Revenue', rev);
  const costOfSales = section('cogs', 'Cost of sales', cogs);
  const expenses = section('expenses', 'Operating expenses', exp);
  const otherIncome = section('other', 'Other income / (expense)', other);
  const grossProfit = revenue.total - costOfSales.total;
  const operatingProfit = grossProfit - expenses.total;
  return { revenue, costOfSales, grossProfit, expenses, operatingProfit, otherIncome, netProfit: operatingProfit + otherIncome.total };
}

const ASSET_GROUPS: Array<{ key: string; label: string; types: AccountTypeValue[] }> = [
  { key: 'cash', label: 'Cash and banks', types: ['cash', 'bank'] },
  { key: 'ar', label: 'Receivables', types: ['accounts_receivable'] },
  { key: 'custody', label: 'Employee custodies', types: ['custody'] },
  { key: 'other', label: 'Other current assets (incl. VAT input)', types: ['current_assets'] },
  { key: 'fixed', label: 'Fixed assets (net of depreciation)', types: ['fixed_assets'] },
];
const LIAB_GROUPS: Array<{ key: string; label: string; types: AccountTypeValue[] }> = [
  { key: 'ap', label: 'Payables', types: ['accounts_payable'] },
  { key: 'other', label: 'Other liabilities (VAT output, commissions)', types: ['liabilities'] },
];

/** Balance sheet at `to`, with earnings closed into equity. */
export function balanceSheet(db: ShipERPDatabase, opt: StatementOptions = {}): BalanceSheet {
  const today = opt.today || new Date().toISOString().slice(0, 10);
  const asOf = opt.to || today;
  const cumulative = netByAccount(db, { to: asOf, branchOk: opt.branchOk });
  const before = opt.from ? netByAccount(db, { to: prevDay(opt.from), branchOk: opt.branchOk }) : new Map<string, number>();

  const bs: StatementLine[] = [];
  let retainedSigned = 0; // credit-positive
  let currentSigned = 0;
  for (const acc of db.acct || []) {
    const t = normalizeAccountType(acc.type, acc);
    const cls = accountTypeMeta(t).cls;
    const open = openingSigned(db, acc, today);
    const cum = cumulative.get(acc.id) || 0;
    if (cls === 'revenue' || cls === 'expense') {
      const prior = open + (before.get(acc.id) || 0);
      retainedSigned -= prior;
      currentSigned -= cum - (before.get(acc.id) || 0);
      continue;
    }
    const total = open + cum;
    if (total) bs.push(line(acc, total));
  }
  const assets = ASSET_GROUPS.map((g) => section(g.key, g.label, bs.filter((l) => l.cls === 'asset' && g.types.includes(l.type))));
  const liabilities = LIAB_GROUPS.map((g) => section(g.key, g.label, bs.filter((l) => l.cls === 'liability' && g.types.includes(l.type))));
  const equity = section('equity', 'Capital and reserves', bs.filter((l) => l.cls === 'equity'));
  const totalAssets = assets.reduce((s, x) => s + x.total, 0);
  const totalLiabilities = liabilities.reduce((s, x) => s + x.total, 0);
  const totalEquity = equity.total + retainedSigned + currentSigned;
  return {
    asOf,
    assets: assets.filter((s) => s.lines.length),
    totalAssets,
    liabilities: liabilities.filter((s) => s.lines.length),
    totalLiabilities,
    equity,
    retainedEarnings: retainedSigned,
    currentProfit: currentSigned,
    totalEquity,
    difference: totalAssets - totalLiabilities - totalEquity,
  };
}

function prevDay(d: string): string {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ VAT return */

export interface VatRow {
  id: string;
  entry_id?: string;
  date: string;
  /** Journal number. */
  no: string;
  source: string;
  /** Document number (invoice, note, bill, custody...). */
  doc_no: string;
  party: string;
  memo: string;
  /** Net taxable base of the same entry (EGP minor), signed like the VAT. */
  base: number;
  /** VAT in EGP minor: output = credit-positive, input = debit-positive. */
  vat: number;
}

export interface VatReturn {
  output: VatRow[];
  input: VatRow[];
  outputVat: number;
  inputVat: number;
  outputBase: number;
  inputBase: number;
  /** Output - input: positive = payable to the Egyptian Tax Authority, negative = credit carried forward. */
  net: number;
  bySource: Array<{ side: 'output' | 'input'; source: string; count: number; vat: number }>;
}

/**
 * VAT return from the VAT accounts: every posting to VAT output (2210) and VAT input (1510)
 * in the period, whatever produced it (invoices, debit / credit notes, vendor bills, custody
 * expense receipts, manual journals, reversals). Ties to the account balances by construction.
 */
export function vatReturn(db: ShipERPDatabase, opt: StatementOptions = {}): VatReturn {
  const vatOut = (db.acct || []).find((a) => a.sys === 'vat_out');
  const vatIn = (db.acct || []).find((a) => a.sys === 'vat_in');
  const ids = [vatOut?.id, vatIn?.id].filter(Boolean) as string[];
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const journals = new Map((db.journals || []).map((j) => [j.id, j]));
  const rows = { output: [] as VatRow[], input: [] as VatRow[] };
  if (!ids.length) return { output: [], input: [], outputVat: 0, inputVat: 0, outputBase: 0, inputBase: 0, net: 0, bySource: [] };

  for (const p of postings(db, { acct: ids, from: opt.from || undefined, to: opt.to || undefined })) {
    if (opt.branchOk && !opt.branchOk(p.branch_id)) continue;
    const isOut = p.acct === vatOut?.id;
    const vat = isOut ? -p.base : p.base;
    // Taxable base: revenue (output) or expense / COGS / fixed asset (input) lines of the same entry.
    let base = 0;
    let party = p.party_name || '';
    const j = p.entry_id ? journals.get(p.entry_id) : undefined;
    if (j) {
      for (const l of j.lines) {
        if (!party && l.party_name) party = l.party_name;
        const a = accById.get(l.acct);
        if (!a || ids.includes(a.id)) continue;
        const t = normalizeAccountType(a.type, a);
        const cls = accountTypeMeta(t).cls;
        const signed = toMinor(l.debit || '0') - toMinor(l.credit || '0');
        if (isOut && cls === 'revenue' && a.sys !== 'fx') base -= signed;
        if (!isOut && (cls === 'expense' || t === 'fixed_assets') && a.sys !== 'fx') base += signed;
      }
    }
    const row: VatRow = {
      id: p.id,
      entry_id: p.entry_id,
      date: p.date,
      no: p.no,
      source: p.source,
      doc_no: p.source_no || p.no,
      party,
      memo: p.memo,
      base,
      vat,
    };
    (isOut ? rows.output : rows.input).push(row);
  }
  const sum = (rs: VatRow[], k: 'vat' | 'base') => rs.reduce((s, r) => s + r[k], 0);
  const groups = new Map<string, { side: 'output' | 'input'; source: string; count: number; vat: number }>();
  for (const side of ['output', 'input'] as const) {
    for (const r of rows[side]) {
      const k = `${side}|${r.source}`;
      const g = groups.get(k) || { side, source: r.source, count: 0, vat: 0 };
      g.count += 1;
      g.vat += r.vat;
      groups.set(k, g);
    }
  }
  const outputVat = sum(rows.output, 'vat');
  const inputVat = sum(rows.input, 'vat');
  return {
    output: rows.output,
    input: rows.input,
    outputVat,
    inputVat,
    outputBase: sum(rows.output, 'base'),
    inputBase: sum(rows.input, 'base'),
    net: outputVat - inputVat,
    bySource: [...groups.values()],
  };
}

/**
 * Sales with no VAT in the period, split by the invoice lines' VAT code (Egyptian VAT return lines):
 * zero-rated (exports, international transport; the default) and exempt. EGP minor at each invoice's rate.
 */
export function noVatSales(
  db: ShipERPDatabase,
  opt: StatementOptions = {},
): { zeroRated: number; exempt: number } {
  const out = { zeroRated: 0, exempt: 0 };
  for (const inv of db.invoices || []) {
    const date = (inv.created_at || '').slice(0, 10);
    if (opt.from && date < opt.from) continue;
    if (opt.to && date > opt.to) continue;
    if (opt.branchOk && !opt.branchOk(inv.branch_id)) continue;
    const rate = Number(inv.rate || 1) || 1;
    for (const l of inv.lines || []) {
      if (inv.taxable && l.tx) continue;
      const amt = Math.round(toMinor(l.unit || '0') * (Number(l.qty) || 0) * rate);
      if (l.no_vat === 'exempt') out.exempt += amt;
      else out.zeroRated += amt;
    }
  }
  return out;
}
