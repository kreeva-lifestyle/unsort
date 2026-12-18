// The sub-components on the job paper (owner, 16–17 Dec 2026): what is
// embroidered, how many, a note on each, and — on the copy with money — the
// price per unit, the line amount (number × price) and their total. Without
// money and without notes they sit three to a line; otherwise one to a line,
// the note under it in full. Once receipts have brought some back, each row
// says how much came back and how much is still to come (owner, 18 Dec 2026).
import type { JobDetail } from './jobworkModel';
import { qty, unitShort, inr, n } from './jobworkModel';
import { C, W, PAD, type Doc } from './jobworkDoc';
import { subsBack, subKey, subUnitWord } from './jobworkSubsBack';

/** A note in lines of about `max` letters, broken at spaces. */
export const wrapWords = (s: string, max: number) => s.split(/\s+/).filter(Boolean).reduce<string[]>((out, w) =>
  (out.length && (out[out.length - 1] + ' ' + w).length <= max ? (out[out.length - 1] += ' ' + w, out) : [...out, w]), []);
/** Items joined with " · " in lines of about `max` letters, broken only between items (an item longer than a line is word-wrapped). */
export const itemLines = (items: string[], max: number) => items.reduce<string[]>((out, c, i) => {
  const last = out[out.length - 1], add = i ? ` · ${c}` : c;
  if (last !== undefined && (last + add).length <= max) { out[out.length - 1] = last + add; return out; }
  return [...out, ...(c.length > max ? wrapWords(c, max) : [c])];
}, []);
const perUnit = (u: string) => (u === 'Pcs' ? 'pc' : u === 'Meter' ? 'm' : unitShort(u));
/** Number × price to the paisa; null for a row saved before prices were asked for. */
export const subAmount = (r: { qty: number | string; price?: number | string | null }) =>
  r.price == null || r.price === '' ? null : Math.round(n(r.qty) * n(r.price) * 100) / 100;

export function subTable(doc: Doc, d: JobDetail, money: boolean) {
  const rows = d.subcomponents ?? [];
  if (!rows.length) return;
  // What came back so far, by name: a line under the first row of that name.
  const back = subsBack(d.entries ?? []), anyBack = rows.some(r => (back[subKey(r.name)] ?? 0) > 0), told = new Set<string>();
  const backLine = (r: { name: string; unit: string }) => {
    const k = subKey(r.name), b = back[k] ?? 0;
    if (!(b > 0) || told.has(k)) return ''; told.add(k);
    const made = rows.filter(x => subKey(x.name) === k).reduce((t, x) => t + n(x.qty), 0), left = Math.max(0, Math.round((made - b) * 100) / 100), u = subUnitWord(r.unit);
    return `Back ${qty(b)} ${u}${left > 0 ? ` · ${qty(left)} ${u} still to come` : ' · all back'}`;
  };
  const qx = money ? PAD + 450 : W - PAD, px = PAD + 570;
  doc.y += 22; doc.text(`SUB-COMPONENTS (${rows.length})`, PAD, 9, 700, C.soft);
  if (money) { doc.text('QTY', qx, 9, 700, C.soft, 'right'); doc.text('PRICE', px, 9, 700, C.soft, 'right'); doc.text('AMOUNT', W - PAD, 9, 700, C.soft, 'right'); }
  doc.y += 6; doc.rule();
  if (!money && !rows.some(r => r.note?.trim()) && !anyBack) {
    const cw = (W - 2 * PAD) / 3;
    rows.forEach((r, k) => {
      if (k % 3 === 0) doc.y += 22;
      const x = PAD + (k % 3) * cw;
      doc.text(r.name, x, 12, 600, C.ink, 'left', cw - 90);
      doc.text(`${qty(n(r.qty))} ${unitShort(r.unit)}`, x + cw - 16, 12, 700, C.ink, 'right');
    });
  } else {
    rows.forEach(r => {
      doc.y += 22; doc.text(r.name, PAD, 12, 600, C.ink, 'left', money ? 330 : 430);
      doc.text(`${qty(n(r.qty))} ${unitShort(r.unit)}`, qx, 12, 700, C.ink, 'right');
      const amt = subAmount(r);
      if (money) { doc.text(amt == null ? '—' : `@ ${inr(n(r.price))}/${perUnit(r.unit)}`, px, 12, 400, C.mid, 'right'); doc.text(amt == null ? '—' : inr(amt), W - PAD, 12, 700, C.ink, 'right'); }
      const bl = backLine(r);
      if (bl) { doc.y += 15; doc.text(bl, PAD + 12, 11, 600, C.green, 'left', W - 2 * PAD - 12); }
      wrapWords(r.note?.trim() ?? '', 100).forEach(line => { doc.y += 15; doc.text(line, PAD + 12, 11, 400, C.mid, 'left', W - 2 * PAD - 12); });
    });
  }
  doc.y += 10; doc.rule();
  const priced = rows.map(subAmount).filter((a): a is number => a != null);
  if (money && priced.length) {
    doc.y += 20; doc.text(`Sub-components total  ${inr(Math.round(priced.reduce((t, a) => t + a, 0) * 100) / 100)}`, W - PAD, 13, 800, C.ink, 'right');
    doc.y += 8; doc.rule();
  }
}
