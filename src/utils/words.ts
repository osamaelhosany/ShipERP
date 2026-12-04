import { inWords } from './printData';

const SCALES: Array<[number, string]> = [
  [1_000_000_000, 'BILLION'],
  [1_000_000, 'MILLION'],
  [1_000, 'THOUSAND'],
];

/** Whole number in English words: 1250300 -> "ONE MILLION TWO HUNDRED FIFTY THOUSAND THREE HUNDRED". */
export function numberInWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n < 1000) return inWords(n);
  const parts: string[] = [];
  for (const [v, name] of SCALES) {
    if (n >= v) {
      parts.push(`${numberInWords(Math.floor(n / v))} ${name}`);
      n %= v;
    }
  }
  if (n > 0) parts.push(inWords(n));
  return parts.join(' ');
}

/** Amount in words for cheques and vouchers: "USD ONE THOUSAND TWO HUNDRED AND 50/100 ONLY". */
export function amountInWords(amount: string | number, currency: string): string {
  const minor = Math.round(Math.abs(parseFloat(String(amount)) || 0) * 100);
  const whole = Math.floor(minor / 100);
  const cents = minor % 100;
  return `${currency} ${numberInWords(whole)}${cents ? ` AND ${String(cents).padStart(2, '0')}/100` : ''} ONLY`;
}
