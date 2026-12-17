// The sub-components on the job paper (owner, 16–17 Dec 2026): what is
// embroidered, how many, a note on each, and — on the copy with money — the
// price per unit, the line amount (number × price) and their total. Without
// money and without notes they sit three to a line; otherwise one to a line,
// the note under it in full.
import type { JobDetail } from './jobworkModel';
import { qty, unitShort, inr, n } from './jobworkModel';
import { C, W, PAD, type Doc } from './jobworkDoc';

/** A note in lines of about `max` letters, broken at spaces. */
const wrapWords = (s: string, max: number) => s.split(/\s+/).filter(Boolean).reduce<string[]>((out, w) =>
  (out.length && (out[out.length - 1] + ' ' + w).length <= max ? (out[out.length - 1] += ' ' + w, out) : [...out, w]), []);
const perUnit = (u: string) => (u === 'Pcs' ? 'pc' : u === 'Meter' ? 'm' : unitShort(u));
/** Number × price to the paisa; null for a row saved before prices were asked for. */
export const subAmount = (r: { qty: number | string; price?: number | string | null }) =>
  r.price == null || r.price === '' ? null : Math.round(n(r.qty) * n(r.price) * 100) / 100;

export function subTable(doc: Doc, d: JobDetail, money: boolean) {
  const rows = d.subcomponents ?? [];
  if (!rows.length) return;
  const qx = money ? PAD + 450 : W - PAD, px = PAD + 570;
  doc.y += 22; doc.text(`SUB-COMPONENTS (${rows.length})`, PAD, 9, 700, C.soft);
  if (money) { doc.text('QTY', qx, 9, 700, C.soft, 'right'); doc.text('PRICE', px, 9, 700, C.soft, 'right'); doc.text('AMOUNT', W - PAD, 9, 700, C.soft, 'right'); }
  doc.y += 6; doc.rule();
  if (!money && !rows.some(r => r.note?.trim())) {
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
