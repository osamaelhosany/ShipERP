/**
 * Pure calculation utilities for ShipERP
 */

export const TARIFF: Record<string, string> = {
  '20GP': '950.00',
  '40GP': '1600.00',
  '40HC': '1750.00',
};

export const LCL_CBM_RATE = '85.00';

export function toMinor(s: string | number | undefined | null): number {
  const val = parseFloat(String(s || 0));
  return Math.round((isNaN(val) ? 0 : val) * 100);
}

export function fromMinor(n: number): string {
  return ((n || 0) / 100).toFixed(2);
}

export function calculateLinerFreight(
  cargoMode: 'fcl' | 'lcl',
  containerType = '20GP',
  qty = 1,
  cbm = 1
): string {
  if (cargoMode === 'fcl') {
    const rate = TARIFF[containerType] || '950.00';
    return fromMinor(toMinor(rate) * Math.max(1, qty));
  } else {
    const effectiveCbm = Math.max(parseFloat(String(cbm)) || 1, 1);
    return fromMinor(Math.round(toMinor(LCL_CBM_RATE) * effectiveCbm));
  }
}

export function calculateCharterFreight(
  dailyRate: string | number = '12000.00',
  days = 10
): string {
  return fromMinor(toMinor(dailyRate) * Math.max(1, days));
}

export function calculateTeu(
  cargoMode: 'fcl' | 'lcl',
  containerType = '20GP',
  qty = 1
): number {
  if (cargoMode !== 'fcl') return 0;
  const factor = containerType.startsWith('20') ? 1 : 2;
  return factor * Math.max(0, qty);
}

export interface InvoiceLineCalc {
  qty: string | number;
  unit: string | number;
  tx?: boolean;
}

export function calculateInvoiceTotals(
  lines: InvoiceLineCalc[],
  isTaxable: boolean,
  taxRatePercent: string | number
): { sub: number; tax: number; total: number } {
  let sub = 0;
  let taxableBase = 0;
  const ratePct = parseFloat(String(taxRatePercent || 0)) || 0;

  for (const line of lines) {
    const q = Math.max(0, parseFloat(String(line.qty || 0)) || 0);
    const lineAmt = Math.round(toMinor(line.unit) * q);
    sub += lineAmt;
    if (line.tx) {
      taxableBase += lineAmt;
    }
  }

  const tax = isTaxable ? Math.round((taxableBase * ratePct) / 100) : 0;
  return {
    sub,
    tax,
    total: sub + tax,
  };
}

export function getRateOf(code: string, rates: Array<{ code: string; rate: string }>): number {
  if (code === 'EGP') return 1;
  const match = rates.find((r) => r.code.toUpperCase() === code.toUpperCase());
  return match ? parseFloat(match.rate) || 0 : 0;
}

export function getRateOfForDate(
  code: string,
  date: string,
  rates: Array<{ code: string; rate: string }> = [],
  rateHistory: Array<{ code: string; date: string; rate: string }> = []
): number {
  if (code.toUpperCase() === 'EGP') return 1;
  if (date && rateHistory.length > 0) {
    const matching = rateHistory
      .filter((h) => h.code.toUpperCase() === code.toUpperCase() && h.date <= date)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (matching.length > 0) {
      const parsed = parseFloat(matching[0].rate);
      if (parsed > 0) return parsed;
    }
  }
  return getRateOf(code, rates);
}

export function convertToEgp(
  amountStrOrNum: string | number,
  currencyCode: string,
  rateOverride?: string | number,
  rates: Array<{ code: string; rate: string }> = []
): number {
  if (currencyCode === 'EGP') {
    return toMinor(amountStrOrNum);
  }
  const explicitRate = parseFloat(String(rateOverride || 0)) || 0;
  const rate = explicitRate > 0 ? explicitRate : getRateOf(currencyCode, rates);
  return Math.round(toMinor(amountStrOrNum) * rate);
}

export function calculateNetProfit(
  revEgpMinor: number,
  directCostEgpMinor: number,
  overheadPct: number = 0,
  extraExpenseEgpMinor: number = 0,
  taxPct: number = 0
): {
  gross: number;
  oh: number;
  ex: number;
  preTax: number;
  tx: number;
  net: number;
} {
  const gross = revEgpMinor - directCostEgpMinor;
  const oh = Math.round((revEgpMinor * (overheadPct || 0)) / 100);
  const ex = extraExpenseEgpMinor;
  const preTax = gross - oh - ex;
  const tx = preTax > 0 ? Math.round((preTax * (taxPct || 0)) / 100) : 0;
  return {
    gross,
    oh,
    ex,
    preTax,
    tx,
    net: preTax - tx,
  };
}

export function calculateAcidDeadline(
  etaIsoString?: string,
  vtype: 'short' | 'other' = 'other',
  status?: string,
  nowMs = Date.now()
): { text: string; overdue: boolean; hours: number; badgeClass: string } | null {
  if (!etaIsoString) return null;
  if (['manifest_submitted', 'accepted', 'cleared'].includes(status || '')) {
    return null;
  }
  const etaMs = new Date(etaIsoString).getTime();
  if (isNaN(etaMs)) return null;

  // ECA ACI Shipping Lines Guide: e-manifest due 48h before berthing for every voyage type.
  void vtype;
  const leadHours = 48;
  const deadlineMs = etaMs - leadHours * 3600 * 1000;
  const diffMs = deadlineMs - nowMs;
  const diffHours = Math.abs(Math.round(diffMs / (3600 * 1000)));
  const days = Math.floor(diffHours / 24);
  const remainingHours = diffHours % 24;
  const timeFormatted = days > 0 ? `${days}d ${remainingHours}h` : `${diffHours}h`;

  if (diffMs < 0) {
    return {
      text: `Manifest overdue by ${timeFormatted}`,
      overdue: true,
      hours: diffHours,
      badgeClass: 'text-red-500 border-red-500 bg-red-500/10',
    };
  } else {
    const isImminent = diffMs < 24 * 3600 * 1000;
    return {
      text: `Manifest due in ${timeFormatted}`,
      overdue: false,
      hours: diffHours,
      badgeClass: isImminent
        ? 'text-amber-500 border-amber-500 bg-amber-500/10'
        : 'text-emerald-500 border-emerald-500 bg-emerald-500/10',
    };
  }
}

export function calculateKpiBonus(
  doneCount: number,
  totalCount: number,
  bonusRateEgpMinor: number,
  minCompletionPct: number,
  targetMinTransactions: number
): {
  qualified: boolean;
  pct: number;
  bonus: number;
} {
  const pct = totalCount > 0 ? Math.round((doneCount * 100) / totalCount) : 0;
  const qualified =
    totalCount > 0 && doneCount >= targetMinTransactions && pct >= minCompletionPct;
  const bonus = qualified ? Math.round(doneCount * bonusRateEgpMinor) : 0;
  return { qualified, pct, bonus };
}
