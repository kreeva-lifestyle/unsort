// Who QC is waiting for (owner, 9 Dec 2026: if one tailor alone was given a
// piece, QC should not have to pick him; a tailor given 24 pieces cannot hand
// in 25; "on each receiving QC people should know how much pcs are yet to come
// from that tailor"). Read off the pipeline's Stitching cards and the QC
// receipts: for a piece, the tailors who were given it (their cards for that
// piece, else their whole-set cards) with what they were given, what QC has
// taken and what is still to come, size by size. The database applies the same
// limit to every receipt (flow_qc_receipts_card_limit; on a floor phone,
// flow_floor_qc). Pure.
import type { FlowQcReceipt, FlowStep } from '../../types/flow';

const lc = (s: string | null | undefined) => (s || '').trim().toLowerCase();
const up = (s: string | null | undefined) => (s || '').trim().toUpperCase();
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const sameName = (a: string | null | undefined, b: string | null | undefined) => lc(a) === lc(b);

/** One size of a tailor's share of a piece. size '' = his card carries no size; given null = no number on the card, so no limit. */
export interface ShareRow { size: string; given: number | null; got: number; left: number | null }
export interface Share { name: string; piece: string; rows: ShareRow[]; given: number | null; got: number; left: number | null }
export interface Giver { name: string; shares: Share[] }

/** The tailors who were given `piece` on the Stitching steps, each with their share of it. `order` = the design's sizes. */
export function sharesOf(steps: FlowStep[], receipts: FlowQcReceipt[], piece: string, order: string[] = []): Share[] {
  const c = up(piece);
  const cards = steps.filter(s => s.kind === 'stitching').flatMap(s => s.people ?? []).filter(p => p.name.trim());
  return [...new Set(cards.map(p => lc(p.name)))].flatMap((key): Share[] => {
    const mine = cards.filter(p => lc(p.name) === key), own = mine.filter(p => up(p.component) === c);
    const use = own.length ? own : mine.filter(p => !up(p.component));
    if (!use.length) return [];
    const got = (size: string) => r3(receipts.filter(r => lc(r.giver) === key && up(r.component) === c && (!size || up(r.size) === size)).reduce((t, r) => t + Number(r.qty), 0));
    const by = new Map<string, number | null>();
    for (const p of use) { const k = up(p.size), cur = by.get(k) ?? null; by.set(k, p.planned == null ? cur : r3((cur ?? 0) + Number(p.planned))); }
    const sizes = [...order.map(up).filter(s => by.has(s)), ...[...by.keys()].filter(k => !order.map(up).includes(k)).sort()];
    const rows = sizes.map((size): ShareRow => { const given = by.get(size) ?? null, g = got(size); return { size, given, got: g, left: given == null ? null : Math.max(0, r3(given - g)) }; });
    const given = rows.every(r => r.given == null) ? null : r3(rows.reduce((t, r) => t + (r.given ?? 0), 0)), all = got('');
    return [{ name: mine[0].name.trim(), piece: c, rows, given, got: all, left: given == null ? null : Math.max(0, r3(given - all)) }];
  });
}

/** The tailors who were given every one of `pieces` (what came in together), with their share of each. */
export function giversFor(steps: FlowStep[], receipts: FlowQcReceipt[], pieces: string[], order: string[] = []): Giver[] {
  const per = pieces.map(p => sharesOf(steps, receipts, p, order));
  if (!per.length) return [];
  return per[0].filter(s => per.every(list => list.some(x => sameName(x.name, s.name))))
    .map(s => ({ name: s.name, shares: per.map(list => list.find(x => sameName(x.name, s.name)) as Share) }));
}

/** What `giver` was given of each of `pieces` — only the pieces he has a card for. */
export const sharesFor = (steps: FlowStep[], receipts: FlowQcReceipt[], pieces: string[], giver: string, order: string[] = []): Share[] =>
  pieces.flatMap(c => sharesOf(steps, receipts, c, order).filter(s => sameName(s.name, giver)));
/** The tailors named on the pipeline's Stitching cards. */
export const tailorsOn = (steps: FlowStep[]): string[] =>
  [...new Map(steps.filter(s => s.kind === 'stitching').flatMap(s => s.people ?? []).filter(p => p.name.trim()).map(p => [lc(p.name), p.name.trim()])).values()];
/** The pipeline's job workers: who does its job work steps (a linked step carries its order's vendor). */
export const jobWorkers = (steps: FlowStep[]): string[] =>
  [...new Map(steps.filter(s => s.kind === 'jobwork' && lc(s.assignee)).map(s => [lc(s.assignee), (s.assignee ?? '').trim()])).values()];
/** Pieces with no cutting or stitching come from the store. */
export const STORE = 'Store';

/** Why these lots cannot be taken against this share ('' = they can): each lot lands on his card of that size, else on
 *  his card without a size, and a card with a number is the limit. */
export function overShare(sh: Share, lots: { size: string | null; qty: number }[]): string {
  const typed = new Map<string, number>(), sizes = sh.rows.map(r => r.size).filter(Boolean).join(', ');
  for (const l of lots) {
    const row = sh.rows.find(r => r.size === up(l.size)) ?? sh.rows.find(r => !r.size);
    if (!row) return l.size
      ? `${sh.name} was given ${sh.piece} only in ${sizes}. Enter the pieces under those sizes, or add a card for ${up(l.size)} on the Stitching step first.`
      : `${sh.name} was given ${sh.piece} by size (${sizes}). Enter the pieces under their sizes.`;
    typed.set(row.size, r3((typed.get(row.size) || 0) + l.qty));
  }
  for (const row of sh.rows) {
    const t = typed.get(row.size) || 0;
    if (row.left != null && t > row.left) return `Only ${n(row.left)} ${sh.piece}${row.size ? ` in size ${row.size}` : ''} can still come from ${sh.name}: ${n(row.given ?? 0)} given, ${n(row.got)} already received. Enter fewer, or raise the number on the tailor’s card first.`;
  }
  return '';
}

/** "14 of 24 still to come (S 6 · M 8)", "all 24 received", or "12 received" when his card has no number. */
export function comeLine(sh: Share): string {
  if (sh.left == null || sh.given == null) return `${n(sh.got)} received`;
  if (sh.left === 0) return `all ${n(sh.given)} received`;
  const by = sh.rows.some(r => r.size) ? sh.rows.filter(r => (r.left ?? 0) > 0).map(r => `${r.size || 'no size'} ${n(r.left ?? 0)}`).join(' · ') : '';
  return `${n(sh.left)} of ${n(sh.given)} still to come${by ? ` (${by})` : ''}`;
}
