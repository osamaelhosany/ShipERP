/**
 * Fixed asset register and depreciation.
 *
 * Acquisition   Dr asset cost account            Cr bank / cash / payables / opening equity
 * Depreciation  Dr Depreciation expense (6200)   Cr Accumulated depreciation (1690)   monthly, per run
 * Disposal      Dr Accumulated depreciation, Dr bank (proceeds)   Cr asset cost   +/- gain or loss (4910)
 */
import { FixedAsset, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { BASE_CCY, LedgerError, LineInput, fxRate, newId, normalizeAccountType, postEntry, sysAccount } from './ledger';

const monthOf = (d: string) => d.slice(0, 7);
export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
};
export const monthsBetween = (a: string, b: string) => {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Cost and salvage in EGP minor units. */
function baseValues(db: ShipERPDatabase, a: FixedAsset) {
  const rate = a.currency === BASE_CCY ? 1 : fxRate(db, a.currency, a.acquired) || 1;
  return { cost: Math.round(toMinor(a.cost) * rate), salvage: Math.round(toMinor(a.salvage || 0) * rate) };
}

export function accumulated(a: FixedAsset): number {
  return toMinor(a.accumulated || 0) + toMinor(a.opening_accum || 0);
}

export function netBookValue(db: ShipERPDatabase, a: FixedAsset): number {
  return baseValues(db, a).cost - accumulated(a);
}

/** First month depreciation is charged (the month the asset is put in use). */
export const depStartMonth = (a: FixedAsset) => monthOf(a.dep_start || a.acquired);

/** Depreciation for one month given the net book value at the start of that month (EGP minor). */
export function monthlyCharge(db: ShipERPDatabase, a: FixedAsset, nbv: number): number {
  const { cost, salvage } = baseValues(db, a);
  const depreciable = Math.max(0, nbv - salvage);
  if (depreciable <= 0 || a.life_months <= 0) return 0;
  let charge: number;
  if (a.method === 'declining') {
    // Double declining balance, annual rate 2 / life in years, applied monthly.
    charge = Math.round((nbv * 2) / a.life_months);
  } else {
    charge = Math.round((cost - salvage) / a.life_months);
  }
  return Math.min(charge, depreciable);
}

/** Depreciation due for an asset from the month after `dep_to` up to `toMonth` (inclusive). */
export function depreciationDue(db: ShipERPDatabase, a: FixedAsset, toMonth: string): { amount: number; months: number; from?: string } {
  if (a.status !== 'active') return { amount: 0, months: 0 };
  const start = a.dep_to ? addMonths(a.dep_to, 1) : depStartMonth(a);
  if (start > toMonth) return { amount: 0, months: 0 };
  let nbv = netBookValue(db, a);
  let total = 0;
  let months = 0;
  for (let m = start; m <= toMonth; m = addMonths(m, 1)) {
    const c = monthlyCharge(db, a, nbv);
    if (c <= 0) break;
    total += c;
    nbv -= c;
    months += 1;
  }
  return { amount: total, months, from: start };
}

/** Month-by-month schedule over the whole life (for the asset card). */
export function schedule(db: ShipERPDatabase, a: FixedAsset): Array<{ month: string; charge: number; accumulated: number; nbv: number; posted: boolean }> {
  const { cost } = baseValues(db, a);
  let nbv = cost - toMinor(a.opening_accum || 0);
  let acc = toMinor(a.opening_accum || 0);
  const out = [];
  let m = depStartMonth(a);
  for (let i = 0; i < a.life_months + 1 && out.length < 600; i += 1, m = addMonths(m, 1)) {
    const c = monthlyCharge(db, a, nbv);
    if (c <= 0) break;
    nbv -= c;
    acc += c;
    out.push({ month: m, charge: c, accumulated: acc, nbv, posted: !!a.dep_to && m <= a.dep_to });
  }
  return out;
}

export interface AssetInput {
  name: string;
  category?: string;
  location?: string;
  serial?: string;
  acquired: string;
  dep_start?: string;
  cost: string;
  salvage?: string;
  life_months: number;
  method: FixedAsset['method'];
  asset_acct: string;
  currency?: string;
  opening_accum?: string;
  /** Account credited for the purchase; empty = already on the books (no posting). */
  paid_from?: string;
  notes?: string;
  branch_id?: string;
}

export function registerAsset(db: ShipERPDatabase, input: AssetInput, user: string): { db: ShipERPDatabase; asset: FixedAsset } {
  if (!input.name.trim()) throw new LedgerError('Enter the asset name.');
  const acc = (db.acct || []).find((a) => a.id === input.asset_acct);
  if (!acc || normalizeAccountType(acc.type, acc) !== 'fixed_assets' || acc.sys) throw new LedgerError('Choose the fixed asset cost account.');
  if (toMinor(input.cost) <= 0) throw new LedgerError('Cost must be greater than zero.');
  if (toMinor(input.salvage || 0) >= toMinor(input.cost)) throw new LedgerError('Salvage value must be less than cost.');
  if (!(input.life_months > 0)) throw new LedgerError('Useful life must be at least one month.');
  const currency = input.currency || acc.currency || BASE_CCY;
  let next: ShipERPDatabase = { ...db, seq: { ...(db.seq || {}) } };
  const k = `FA-${input.acquired.slice(0, 4)}`;
  next.seq[k] = (next.seq[k] || 0) + 1;
  const asset: FixedAsset = {
    id: newId(),
    no: `${k}-${String(next.seq[k]).padStart(4, '0')}`,
    name: input.name.trim(),
    category: input.category,
    location: input.location,
    serial: input.serial,
    acquired: input.acquired,
    dep_start: input.dep_start || undefined,
    cost: fromMinor(toMinor(input.cost)),
    salvage: fromMinor(toMinor(input.salvage || 0)),
    life_months: Math.round(input.life_months),
    method: input.method,
    asset_acct: acc.id,
    currency,
    accumulated: '0.00',
    opening_accum: toMinor(input.opening_accum || 0) ? fromMinor(toMinor(input.opening_accum)) : undefined,
    status: 'active',
    notes: input.notes,
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  if (input.paid_from) {
    const rate = fxRate(next, currency, input.acquired);
    const r = postEntry(
      next,
      {
        date: input.acquired,
        memo: `Acquisition of ${asset.no} ${asset.name}`,
        source: 'asset',
        source_id: asset.id,
        source_no: asset.no,
        branch_id: input.branch_id,
        lines: [
          { acct: acc.id, amount: asset.cost, currency, rate, side: 'debit' },
          { acct: input.paid_from, amount: asset.cost, currency, rate, side: 'credit' },
        ],
      },
      user
    );
    next = r.db;
    asset.acquisition_journal_id = r.entry.id;
  }
  return { db: { ...next, assets: [asset, ...(db.assets || [])] }, asset };
}

/** Posts depreciation for every active asset up to the end of `toMonth` (YYYY-MM), in one journal. */
export function runDepreciation(db: ShipERPDatabase, toMonth: string, user: string, branch_id?: string): { db: ShipERPDatabase; total: number; count: number; no?: string } {
  const exp = sysAccount(db, 'depreciation');
  const accum = sysAccount(db, 'accum_dep');
  if (!exp || !accum) throw new LedgerError('Depreciation accounts are missing.');
  const due = (db.assets || []).map((a) => ({ a, d: depreciationDue(db, a, toMonth) })).filter((x) => x.d.amount > 0);
  if (!due.length) throw new LedgerError(`Nothing to depreciate up to ${toMonth}.`);
  const lines: LineInput[] = [];
  for (const { a, d } of due) {
    const memo = `${a.no} ${a.name} ${d.from}${d.months > 1 ? ` to ${toMonth}` : ''}`;
    lines.push({ acct: exp.id, amount: fromMinor(d.amount), currency: BASE_CCY, side: 'debit', memo });
    lines.push({ acct: accum.id, amount: fromMinor(d.amount), currency: BASE_CCY, side: 'credit', memo });
  }
  const total = due.reduce((s, x) => s + x.d.amount, 0);
  const { db: next, entry } = postEntry(db, { date: monthEnd(toMonth), memo: `Depreciation up to ${toMonth} (${due.length} assets)`, source: 'depreciation', source_no: toMonth, branch_id, lines }, user);
  const byId = new Map(due.map((x) => [x.a.id, x.d.amount]));
  return {
    db: { ...next, assets: (next.assets || []).map((a) => (byId.has(a.id) ? { ...a, dep_to: toMonth, accumulated: fromMinor(toMinor(a.accumulated) + byId.get(a.id)!) } : a)) },
    total,
    count: due.length,
    no: entry.no,
  };
}

/** Sells or scraps an asset. Depreciation must be posted up to the disposal month first. */
export function disposeAsset(db: ShipERPDatabase, id: string, date: string, proceeds: string, proceedsAcct: string | undefined, user: string): ShipERPDatabase {
  const a = (db.assets || []).find((x) => x.id === id);
  if (!a || a.status !== 'active') throw new LedgerError('Asset not found or already disposed.');
  const pending = depreciationDue(db, a, monthOf(date));
  if (pending.amount > 0) throw new LedgerError(`Post depreciation up to ${monthOf(date)} first (${fromMinor(pending.amount)} EGP pending).`);
  const accum = sysAccount(db, 'accum_dep')!;
  const gainAcc = sysAccount(db, 'asset_disposal');
  if (!gainAcc) throw new LedgerError('Disposal gain / loss account is missing.');
  const { cost } = baseValues(db, a);
  const acc = accumulated(a);
  const proc = toMinor(proceeds || 0);
  if (proc > 0 && !proceedsAcct) throw new LedgerError('Choose the account receiving the proceeds.');
  const procAcc = proceedsAcct ? (db.acct || []).find((x) => x.id === proceedsAcct) : undefined;
  const lines: LineInput[] = [
    { acct: a.asset_acct, amount: a.cost, baseAmount: fromMinor(cost), currency: a.currency, side: 'credit', memo: `${a.no} cost` },
  ];
  if (acc) lines.push({ acct: accum.id, amount: fromMinor(acc), currency: BASE_CCY, side: 'debit', memo: `${a.no} accumulated depreciation` });
  if (proc && procAcc) lines.push({ acct: procAcc.id, amount: fromMinor(proc), side: 'debit', memo: `${a.no} proceeds` });
  const procBase = proc && procAcc ? Math.round(proc * (fxRate(db, procAcc.currency, date) || 1)) : 0;
  const gain = procBase - (cost - acc);
  if (gain) lines.push({ acct: gainAcc.id, amount: '0', baseAmount: fromMinor(Math.abs(gain)), currency: BASE_CCY, side: gain > 0 ? 'credit' : 'debit', memo: gain > 0 ? 'Gain on disposal' : 'Loss on disposal' });
  const { db: next, entry } = postEntry(db, { date, memo: `Disposal of ${a.no} ${a.name}`, source: 'asset', source_id: a.id, source_no: a.no, branch_id: a.branch_id, lines }, user);
  return { ...next, assets: (next.assets || []).map((x) => (x.id === a.id ? { ...x, status: 'disposed' as const, disposed_on: date, disposal_proceeds: fromMinor(proc), disposal_journal_id: entry.id } : x)) };
}
