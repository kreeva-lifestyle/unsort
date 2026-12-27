// Jobwork statement as an image (white document, like the PO share). One
// job: identity, pieces ordered / received / rejected / remaining, material
// sent / returned / with them — a material given as several TPs lists every
// TP under its line — and every movement with its date. A
// jobworker statement: each open job in brief plus the totals. Money (rate,
// bill, paid, due, payments, sub-component prices) appears only when asked
// for — the default copy can go to the jobworker's supervisor. An embroidery
// job lists its sub-components (jobworkImageSubs.ts) above the material, and
// ends with the owner's important notes in Gujarati (jobworkNotesGu.ts).
import type { JobDetail } from './jobworkModel';
import { materialBalances, groupBalances, rowsNote, timeline, linesText, fmtDate, today, shortDate, qty, qu, per, mixedQty, unitShort, inr, n, PAY_MODE_LABELS, workState, isEmbroidery } from './jobworkModel';
import { drawLogo } from '../../lib/brandLogo';
import { Doc, C, W, PAD, SANS } from './jobworkDoc';
import { subTable, itemLines } from './jobworkImageSubs';
import { subsBack, subsText, subKey } from './jobworkSubsBack';
import { guNotes } from './jobworkNotesGu';

export { Doc, C, W, PAD } from './jobworkDoc';

/** The logo (loaded by the caller with loadLogo; the name in text when it could not load), the document's name under it. */
export function head(doc: Doc, title: string, right: string, sub: string) {
  const top = doc.y;
  doc.ops.push(ctx => { if (!drawLogo(ctx, PAD, top - 6, 52)) { ctx.font = `700 24px ${SANS}`; ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.fillText('Arya Designs', PAD, top + 22); } });
  doc.y += 22; doc.text(right, W - PAD, 16, 700, C.ink, 'right');
  doc.y += 18; doc.text(sub, W - PAD, 12, 400, C.mid, 'right');
  doc.y += 20; doc.text(title, PAD, 12, 600, C.mid);
  doc.y += 12; doc.rule(C.ink); doc.y += 8;
}

function piecesRow(doc: Doc, d: JobDetail) {
  const j = d.job, cols: [string, number, string][] = [
    ['Ordered', j.pieces, C.ink], ['Received OK', j.pcs_ok, C.green],
    ['Rejected', j.pcs_rejected - j.pcs_rework, j.pcs_rejected - j.pcs_rework ? C.red : C.soft], ['Remaining', j.pcs_remaining, j.pcs_remaining ? C.amber : C.soft],
  ];
  doc.band(54); const w = (W - 2 * PAD) / 4;
  doc.y += 20; cols.forEach(([l], i) => doc.text(l.toUpperCase(), PAD + 14 + i * w, 9, 700, C.soft));
  doc.y += 24; cols.forEach(([, v, c], i) => doc.text(j.qty_unit === 'm' ? qu(v, 'm') : qty(v), PAD + 14 + i * w, 20, 800, c));
  doc.y += 18;
}

/** TPs across the page under their material's line. */
const TP_COLS = 5;

function materialTable(doc: Doc, d: JobDetail) {
  // One line per material: its rows (a row per TP) are added together, and listed under it.
  const rows = groupBalances(materialBalances(d, d.job.pcs_ok, d.job.pieces));
  if (!rows.length) return;
  const xs = [PAD, PAD + 330, PAD + 430, PAD + 530, W - PAD];
  doc.y += 10; doc.text('MATERIAL', xs[0], 9, 700, C.soft);
  ['SENT', 'RETURNED', 'USED', 'WITH THEM'].forEach((h, i) => doc.text(h, xs[i + 1] + (i === 3 ? 0 : 70), 9, 700, C.soft, 'right'));
  doc.y += 6; doc.rule();
  for (const b of rows) {
    const u = unitShort(b.unit), over = b.used != null && b.held < -1e-9;
    doc.y += 20;
    // Nothing of a listed material has gone yet: the line says so (its TPs below are then what is to give).
    const tps = b.rows > 1 ? b.items.filter(it => it.m.qty != null || it.sent > 1e-9) : [], none = b.sent < 1e-9;
    doc.text(b.name + (b.rows > 1 ? ' ' + rowsNote(b) + (none && tps.length ? ' — not given yet' : '') : b.per_piece != null ? `  (${qty(b.per_piece)} ${u}/${per(d.job.qty_unit)})` : ''), xs[0], 12, 600, C.ink, 'left', 320);
    doc.text(`${qty(b.sent)} ${u}`, xs[1] + 70, 12, 400, C.mid, 'right');
    doc.text(`${qty(b.returned)} ${u}`, xs[2] + 70, 12, 400, C.mid, 'right');
    doc.text(b.used == null ? '—' : `${qty(b.used)} ${u}`, xs[3] + 70, 12, 400, C.mid, 'right');
    doc.text(over ? `over ${qty(-b.held)} ${u}` : `${qty(b.held)} ${u}`, xs[4], 12, 700, over ? C.red : C.ink, 'right');
    // Every TP, numbered, with its quantity (owner, 5 Dec 2026: "in pdf of jobwork should show all TP's"):
    // what went on it, else what it lists; one that has not (all) gone says "to give". Their total closes the list.
    const cw = (W - 2 * PAD - 16) / TP_COLS, cell = (k: number) => { if (k % TP_COLS === 0) doc.y += 17; return xs[0] + 16 + (k % TP_COLS) * cw; };
    tps.forEach((it, k) => {
      const due = it.m.qty == null ? 0 : Math.max(0, n(it.m.qty) - it.sent), went = it.sent > 1e-9, owed = due > 1e-9 && !none;
      doc.text(`${k + 1})  ${qty(went ? it.sent : n(it.m.qty))} ${u}${owed ? (went ? ` · ${qty(due)} to give` : ' · to give') : ''}`, cell(k), 11, 400, owed ? C.amber : C.mid, 'left', cw - 8);
    });
    if (tps.length) { doc.text(`Total  ${qty(tps.reduce((a, it) => a + Math.max(n(it.m.qty), it.sent), 0))} ${u}`, cell(tps.length), 11, 700, C.ink, 'left', cw - 8); doc.y += 4; }
  }
  doc.y += 8; doc.rule();
}

function moneyLine(doc: Doc, d: JobDetail) {
  const j = d.job;
  doc.y += 22;
  doc.text(`Rate ${inr(j.rate)}/${per(j.qty_unit)}   ·   Bill ${inr(j.bill)} (${qu(j.pcs_ok, j.qty_unit)} OK)   ·   Paid ${inr(j.paid)}`, PAD, 12, 400, C.mid);
  doc.text(`Due ${inr(j.due)}`, W - PAD, 14, 800, n(j.due) > 0 ? C.amber : C.green, 'right');
}

/** One job, full statement with dated movements. */
export function renderJobStatement(d: JobDetail, money: boolean, photo: HTMLImageElement | null): HTMLCanvasElement {
  const doc = new Doc(), j = d.job;
  head(doc, 'Jobwork statement', `JW #${j.jw_number}`, `as of ${fmtDate(today())}`);
  const top = doc.y + 4, tx = photo ? PAD + 96 : PAD;
  if (photo) { doc.y = top; doc.image(photo, PAD, 84); }
  doc.y = top + 22; doc.text(j.sku, tx, 22, 800);
  doc.y += 22; doc.text(`${j.job_type}${j.component ? ' · ' + j.component.toUpperCase() : ''}`, tx, 13, 400, C.mid);
  doc.y += 20; doc.text(`Jobworker: ${j.vendor_name}${j.vendor_phone ? ' · ' + j.vendor_phone : ''}`, tx, 13, 600);
  doc.y += 18; doc.text(`Given ${fmtDate(j.job_date)}${j.expected_date ? '   ·   due back ' + fmtDate(j.expected_date) : ''}   ·   ${workState(j).label}`, tx, 11, 400, C.mid);
  if (j.is_urgent) { doc.y += 18; doc.text(`URGENT${j.urgent_by ? ' — needed by ' + fmtDate(j.urgent_by) : ''}`, tx, 12, 800, C.red); }
  doc.y = Math.max(doc.y, photo ? top + 84 : 0) + 16;
  piecesRow(doc, d);
  subTable(doc, d, money);
  materialTable(doc, d);
  doc.y += 26; doc.text('WHAT MOVED, AND WHEN', PAD, 9, 700, C.soft); doc.y += 6; doc.rule();
  const rows = timeline(d).filter(r => money || r.kind !== 'pay');
  if (!rows.length) { doc.y += 20; doc.text('Nothing sent or received yet.', PAD, 12, 400, C.soft); }
  for (const r of rows) {
    doc.y += 20; doc.text(fmtDate(r.date), PAD, 12, 600, C.ink);
    let t = '';
    if (r.kind === 'pay') t = `Paid ${inr(r.pay.amount)} · ${PAY_MODE_LABELS[r.pay.mode]}${r.pay.reference ? ' · ' + r.pay.reference : ''}`;
    else {
      const e = r.entry, m = linesText(e.jobwork_entry_lines, d.materials, r.kind === 'out'), u = d.job.qty_unit;
      const q = (v: number) => (u === 'm' ? qu(v, u) : qty(v));
      if (r.kind === 'out') t = e.pcs_rework ? `Sent back ${qu(e.pcs_rework, u)} for rework${m ? ` ${m}` : ''}` : m ? `Sent ${m}` : 'Handed over';
      else {
        // An embroidery receipt also names the sub-components that came back (18 Dec 2026).
        const pcs = [e.pcs_ok ? `Received ${q(e.pcs_ok)} OK` : '', e.pcs_rejected ? `${q(e.pcs_rejected)} rejected` : ''].filter(Boolean), s = subsText(e.subs);
        t = [...pcs, s && (pcs.length ? s : `Received ${s}`), m ? `returned ${m}` : ''].filter(Boolean).join(', ') + (e.challan_no ? ` · challan ${e.challan_no}` : '');
      }
      if (e.note) t += ` — ${e.note}`;
    }
    doc.text(t, PAD + 110, 12, 400, r.kind === 'in' ? C.green : r.kind === 'pay' ? C.amber : C.ink, 'left', W - 2 * PAD - 110);
  }
  doc.y += 10; doc.rule();
  if (money) moneyLine(doc, d);
  if (j.notes) { doc.y += 24; doc.text(`Note: ${j.notes}`, PAD, 11, 400, C.mid); }
  if (isEmbroidery(j.job_type)) guNotes(doc);
  return doc.render();
}

/** All open jobs of one jobworker, in brief, with totals; photos[i] is job i's thumbnail. */
export function renderVendorStatement(vendor: string, list: JobDetail[], money: boolean, photos: (HTMLImageElement | null)[] = []): HTMLCanvasElement {
  const doc = new Doc();
  const phone = list.find(d => d.job.vendor_phone)?.job.vendor_phone;
  head(doc, `Pending with ${vendor}${phone ? ' · ' + phone : ''}`, `${list.length} open job${list.length === 1 ? '' : 's'}`, `as of ${fmtDate(today())}`);
  const PH = 56;
  list.forEach((d, i) => {
    const j = d.job, photo = photos[i] ?? null, x = photo ? PAD + PH + 14 : PAD, top = doc.y + 10;
    if (photo) { doc.y = top; doc.image(photo, PAD, PH); }
    doc.y = top + 12; doc.text(`${j.sku}  ·  JW #${j.jw_number}`, x, 15, 800);
    doc.text(`${qty(j.pcs_remaining)} of ${qu(j.pieces, j.qty_unit)} pending`, W - PAD, 13, 700, j.pcs_remaining ? C.amber : C.green, 'right');
    doc.y += 18; doc.text(`${j.job_type}${j.component ? ' · ' + j.component.toUpperCase() : ''} · given ${shortDate(j.job_date)}${j.expected_date ? ' · due ' + shortDate(j.expected_date) : ''} · ${qty(j.pcs_ok)} OK, ${qty(j.pcs_rejected - j.pcs_rework)} rejected${j.last_entry_date ? ' · last movement ' + shortDate(j.last_entry_date) : ''}`, x, 11, 400, C.mid, 'left', W - PAD - x);
    if (j.is_urgent) { doc.y += 16; doc.text(`URGENT${j.urgent_by ? ' — needed by ' + shortDate(j.urgent_by) : ''}`, x, 11, 800, C.red); }
    const back = subsBack(d.entries ?? []), got = (name: string) => back[subKey(name)] ?? 0;
    // Every sub-component in full, over as many lines as it takes (one line used to cut the list short).
    if (d.subcomponents?.length) itemLines(d.subcomponents.map((r, k) => `${k ? '' : 'Sub-components: '}${r.name} ${qty(n(r.qty))} ${unitShort(r.unit)}${got(r.name) > 0 ? `, ${qty(got(r.name))} back` : ''}${money && r.price ? ` @ ${inr(n(r.price))}` : ''}${r.note ? ` (${r.note})` : ''}`), photo ? 96 : 104)
      .forEach((line, k) => { doc.y += k ? 15 : 17; doc.text(line, x, 11, 400, C.mid, 'left', W - PAD - x); });
    const held = groupBalances(materialBalances(d, j.pcs_ok, j.pieces)).filter(b => Math.abs(b.held) > 1e-9);
    if (held.length) { doc.y += 17; doc.text('With them: ' + held.map(b => `${qty(b.held)} ${unitShort(b.unit)} ${b.name}`).join(' · '), x, 11, 600, C.ink, 'left', W - PAD - x); }
    if (money) { doc.y += 17; doc.text(`Bill ${inr(j.bill)} · Paid ${inr(j.paid)} · Due ${inr(j.due)}`, x, 11, 400, C.mid); }
    doc.y = Math.max(doc.y, photo ? top + PH : 0) + 12; doc.rule();
  });
  const pend = (u: string) => list.reduce((t, d) => t + (d.job.qty_unit === u && d.job.status === 'open' ? n(d.job.pcs_remaining) : 0), 0);
  doc.y += 24; doc.text(`Pending: ${mixedQty(pend('pcs'), pend('m'))}`, PAD, 14, 800);
  if (money) doc.text(`Balance due ${inr(list.reduce((t, d) => t + n(d.job.due), 0))}`, W - PAD, 14, 800, C.amber, 'right');
  return doc.render();
}
