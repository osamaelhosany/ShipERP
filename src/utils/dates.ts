/**
 * One place for how ShipERP shows and reads dates.
 *
 * Storage stays ISO (YYYY-MM-DD, or a full ISO timestamp for system stamps such as
 * created_at / audit "at"), so sorting, range filters and Nafeza / ACI interchange keep
 * working. Everything a user sees or types is dd/mm/yyyy, with no time.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/;

/** "2026-12-13", "2026-12-13T18:00" or "2026-12-13T18:00:00.000Z" -> "13/12/2026". Non-ISO text passes through. */
export const fmtDate = (v?: string | null): string => {
  if (!v) return '';
  const s = String(v).trim();
  const m = ISO_RE.exec(s);
  if (!m) return s;
  // A full UTC timestamp (created_at, audit stamps) is shown on the user's local calendar day.
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
};

/** Same as fmtDate but returns a placeholder when empty. */
export const fmtDateOr = (v: string | null | undefined, empty = '-'): string => fmtDate(v) || empty;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as ISO "YYYY-MM-DD". */
export const isoDay = (d: Date = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Date part of any stored value: "2026-12-13T18:00" -> "2026-12-13". */
export const toIsoDate = (v?: string | null): string => {
  if (!v) return '';
  const m = ISO_RE.exec(String(v).trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
};

/** "13/12/2026", "13-12-2026", "13.12.26" or "13122026" -> "2026-12-13"; '' when not a real date. */
export const parseDmy = (text: string): string => {
  const t = text.trim();
  if (!t) return '';
  let d: string, m: string, y: string;
  const sep = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})$/.exec(t);
  const compact = /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (sep) [, d, m, y] = sep;
  else if (compact) [, d, m, y] = compact;
  else return '';
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1) return '';
  const last = new Date(year, month, 0).getDate();
  if (day > last) return '';
  return `${year}-${pad(month)}-${pad(day)}`;
};

/**
 * True once the calendar day of a date-only deadline (e.g. a cut-off) is over.
 * A cut-off on 13/12/2026 is still open all of 13 Dec and has passed from 14 Dec.
 */
export const isDayPast = (v?: string | null, today: string = isoDay()): boolean => {
  const d = toIsoDate(v);
  return !!d && d < today;
};
