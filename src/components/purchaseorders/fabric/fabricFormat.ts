// How the fabric analysis writes its numbers: meters in Indian grouping
// ("18,687 m"), short on chart axes ("6.9K"), rupees through the PO module's
// inr(), a rate per meter with paise, months as "Oct 26".
export { inr } from '../poStats';

export const meters = (v: number) => `${Math.round(v).toLocaleString('en-IN')} m`;
export const compact = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, '')}K` : String(Math.round(v)));
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
export const rate = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/m`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-10" → "Oct 26"; `short` drops the year. */
export const monthLabel = (m: string, short = false) => `${MON[Number(m.slice(5, 7)) - 1]}${short ? '' : ` ${m.slice(2, 4)}`}`;
export const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
