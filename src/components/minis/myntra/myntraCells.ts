// Myntra File Convertor (Minis, owner 2026-12-17): Myntra's new settlement file in, the two old
// "PG FORWARD" / "PG REVERSE" files out. This file reads values from the new file (Myntra writes most
// of them as text: ids, dates, "" or null for empty) and makes the cells of the old one: numbers,
// ids with the "0" format, dates with the old "m/d/yy h:mm" format, text and true/false.
export type Cell = { t: 'n'; v: number; z?: string } | { t: 's'; v: string } | { t: 'b'; v: boolean } | null;
/** One row of the new file, keyed by its header in lower case. */
export type Src = Record<string, unknown>;

const DATE_FMT = 'm/d/yy h:mm';
const DAY_MS = 86400000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** A cell's text without the quotes Myntra wraps some values in. */
export const clean = (v: unknown): string => (v == null ? '' : String(v)).trim().replace(/^"+|"+$/g, '').trim();
/** Myntra writes an empty value as "", null or NA. */
export const blank = (v: unknown): boolean => ['', 'null', 'na'].includes(clean(v).toLowerCase());

/** The number in a cell; 0 for an empty one; null when the cell holds text that is not a number. */
export function toNum(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (blank(v)) return 0;
  const s = clean(v).replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Rounded half away from zero, without the -0 Excel would show as "-0". */
export function round(x: number, places: number): number {
  const f = 10 ** places;
  const r = Math.sign(x) * Math.round(Math.abs(x) * f + 1e-7) / f;
  return r === 0 ? 0 : r;
}

/** Excel's day number for a Myntra date ("2026-06-11 00:00:00", or a cell Excel already made a date). */
export function excelDate(v: unknown): number | null {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? v : null;
  const m = clean(v).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return Number.isFinite(ms) ? (ms - EXCEL_EPOCH) / DAY_MS : null;
}

/** "2026-06-11" for an Excel day number. */
export function dayKey(serial: number): string {
  return new Date(EXCEL_EPOCH + Math.floor(serial + 1e-9) * DAY_MS).toISOString().slice(0, 10);
}

export const cn = (v: number): Cell => ({ t: 'n', v: v === 0 ? 0 : v });
export const cs = (v: string): Cell => ({ t: 's', v });
export const cb = (v: boolean): Cell => ({ t: 'b', v });
export const cd = (serial: number | null): Cell => (serial == null ? null : { t: 'n', v: serial, z: DATE_FMT });
/** Text, or an empty cell when Myntra left it empty. */
export const ct = (v: unknown): Cell => (blank(v) ? null : cs(clean(v)));
/** An id or code as a whole number (with the "0" format where the old file had it, so Excel shows
 *  100165035502 and not 1.00165E+11); kept as text when it is not a plain number. */
export function cid(v: unknown, fmt?: string): Cell {
  const s = clean(v);
  if (blank(s)) return null;
  if (!/^\d{1,15}$/.test(s)) return cs(s);
  return fmt ? { t: 'n', v: Number(s), z: fmt } : { t: 'n', v: Number(s) };
}

const STATE_CODES: Record<string, string> = {
  'ANDHRA PRADESH': 'AP', ASSAM: 'AS', BIHAR: 'BR', CHHATTISGARH: 'CG', DELHI: 'DL', GOA: 'GA', GUJARAT: 'GJ', HARYANA: 'HR',
  'HIMACHAL PRADESH': 'HP', 'JAMMU AND KASHMIR': 'JK', JHARKHAND: 'JH', KARNATAKA: 'KA', KERALA: 'KL', 'MADHYA PRADESH': 'MP',
  MAHARASHTRA: 'MH', PUNJAB: 'PB', RAJASTHAN: 'RJ', 'TAMIL NADU': 'TN', TELANGANA: 'TS', 'UTTAR PRADESH': 'UP',
  UTTARAKHAND: 'UK', 'WEST BENGAL': 'WB', CHANDIGARH: 'CH',
};
/** The two-letter code of the state the order ships from ("GUJARAT" → "GJ"), as the old file had it. */
export const stateCode = (v: unknown): Cell => {
  const code = STATE_CODES[clean(v).toUpperCase().replace(/\s+/g, ' ').replace(/&/g, 'AND')];
  return code ? cs(code) : null;
};
