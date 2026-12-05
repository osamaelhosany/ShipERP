/** ISO 6346 container numbers. Dependency-free so any module (db, print, forms) can use it. */

const ISO_LETTER_VALUES: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v++;
    map[ch] = v++;
  }
  return map;
})();

/** ISO 6346 container number check (format + check digit). */
export function checkContainerNo(raw: string): 'ok' | 'format' | 'check_digit' {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{3}[UJZR]\d{7}$/.test(s)) return 'format';
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = s[i];
    const val = i < 4 ? ISO_LETTER_VALUES[ch] : Number(ch);
    sum += val * Math.pow(2, i);
  }
  const check = (sum % 11) % 10;
  return check === Number(s[10]) ? 'ok' : 'check_digit';
}
