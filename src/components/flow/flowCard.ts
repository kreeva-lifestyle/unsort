// The "Flow card": one pipeline on an A4 page, to print and keep with the
// batch (owner, 7 Dec 2026: "make a flow card PDF in case user wishes to
// print the flow"). The design at the top (SKU, name, photo, pieces, sizes,
// due date), then every step in the order of the canvas — who has it, with
// size and share when it is given out by size, planned, done, status, due —
// and lines to sign. Made like the stock note: drawn on a canvas, placed on
// a PDF page. Printed colours are literals — this is a document, not the app.
import { loadLogo, drawLogo } from '../../lib/brandLogo';
import { skuBigPhoto } from '../../lib/skuThumbs';
import { downloadFile } from '../../lib/downloadFile';
import { exportName } from '../../lib/exportName';
import { loadForCanvas } from '../minis/costing/costingShare';
import { jpegToPdf } from './stockNotePdf';
import { W, H, M, INK, SOFT, LINE, BAND, fit } from './stockNote';
import { fmtDate, todayIST } from './flowStock';
import { KINDS, STEP_STATUS, PIPE_STATUS, flowUnit } from './flowModel';
import type { LinkInfo } from './flowData';
import type { SkuSizes } from './flowSizes';
import type { FlowPipeline, FlowStep } from '../../types/flow';

const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const LH = 30;

/** Who has a step, one line each: "Ramesh · M · 6/9", the linked order, or the single name. */
function whoLines(s: FlowStep, link: LinkInfo | null): string[] {
  const people = (s.people ?? []).filter(p => p.name.trim() || p.size || p.component || p.planned);
  if (people.length) return people.map(p => [p.name.trim() || 'not given yet', p.component, p.size, p.planned ? `${n(p.done)}/${n(p.planned)}` : p.done ? n(p.done) : ''].filter(Boolean).join(' · '));
  const out = [s.assignee, link ? [link.label, link.sub].filter(Boolean).join(' · ') : ''].filter(Boolean) as string[];
  return out.length ? [...new Set(out)] : ['—'];
}

export function drawFlowCard(p: FlowPipeline, steps: FlowStep[], links: Record<string, LinkInfo>, sz: SkuSizes, photo: HTMLImageElement | null): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  const font = (px: number, weight = 400) => { x.font = `${weight} ${px}px Inter, Arial, sans-serif`; };
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  x.textBaseline = 'top';
  drawLogo(x, M, M, 72);
  x.fillStyle = INK; x.textAlign = 'right'; font(40, 700); x.fillText(`FLOW CARD  F-${p.flow_number}`, W - M, M);
  x.fillStyle = SOFT; font(24); x.fillText(`Printed ${fmtDate(todayIST())}`, W - M, M + 52);
  x.textAlign = 'left';
  x.strokeStyle = INK; x.lineWidth = 3; x.beginPath(); x.moveTo(M, M + 104); x.lineTo(W - M, M + 104); x.stroke();
  // The design
  let y = M + 134;
  const PH = 230, textW = W - 2 * M - (photo ? PH + 30 : 0);
  if (photo) {
    const s = Math.max(PH / photo.naturalWidth, PH / photo.naturalHeight), sw = PH / s, sh = PH / s;
    x.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, W - M - PH, y, PH, PH);
    x.strokeStyle = LINE; x.lineWidth = 2; x.strokeRect(W - M - PH, y, PH, PH);
  }
  x.fillStyle = SOFT; font(22, 600); x.fillText('SKU', M, y);
  x.fillStyle = INK; font(58, 700); x.fillText(fit(x, p.sku || '—', textW), M, y + 28);
  font(28, 500); x.fillText(fit(x, p.title, textW), M, y + 104);
  const facts = ([['Pieces', p.pieces ? `${n(p.pieces)} pcs` : ''], ['Type', sz.label], ['Size plan', p.sizes || ''], ['Due', p.due_date ? fmtDate(p.due_date) : ''], ['Status', PIPE_STATUS[p.status].label]] as [string, string][]).filter(f => f[1]);
  facts.forEach(([k, v], i) => {
    x.fillStyle = SOFT; font(22); x.fillText(k, M, y + 152 + i * 34);
    x.fillStyle = INK; font(24, 500); x.fillText(fit(x, v, textW - 140), M + 140, y + 151 + i * 34);
  });
  y += Math.max(PH, 152 + facts.length * 34) + 30;
  // The steps, left to right as on the canvas
  const col = [M + 14, M + 60, M + 300, M + 650, M + 745, M + 840, M + 990];
  x.fillStyle = INK; x.fillRect(M, y, W - 2 * M, 46);
  x.fillStyle = '#ffffff'; font(21, 600);
  ['#', 'STEP', 'WHO HAS IT', 'PLAN', 'DONE', 'STATUS', 'DUE'].forEach((h, i) => x.fillText(h, col[i], y + 13));
  y += 46;
  const top = y, limit = H - M - 190;
  const ordered = [...steps].sort((a, b) => a.x - b.x || a.y - b.y);
  let shown = 0;
  for (const s of ordered) {
    const who = whoLines(s, links[s.po_id || s.jobwork_order_id || ''] ?? null);
    const h = Math.max(2, who.length) * LH + 16;
    if (y + h > limit) break;
    if (shown % 2) { x.fillStyle = BAND; x.fillRect(M, y, W - 2 * M, h); }
    x.fillStyle = INK; font(23); x.fillText(String(shown + 1), col[0], y + 10);
    font(23, 700); x.fillText(fit(x, s.title || KINDS[s.kind].label, col[2] - col[1] - 16), col[1], y + 10);
    x.fillStyle = SOFT; font(20); x.fillText(KINDS[s.kind].label, col[1], y + 10 + LH);
    x.fillStyle = INK; font(22);
    who.forEach((w, i) => x.fillText(fit(x, w, col[3] - col[2] - 16), col[2], y + 10 + i * LH));
    const unit = flowUnit(s.unit);
    x.fillText(s.qty_planned ? n(Number(s.qty_planned)) : '—', col[3], y + 10);
    font(22, 700); x.fillText(n(Number(s.qty_done || 0)), col[4], y + 10);
    if (unit) { x.fillStyle = SOFT; font(19); x.fillText(fit(x, unit, 90), col[3], y + 10 + LH); }
    x.fillStyle = INK; font(22); x.fillText(STEP_STATUS[s.status].label, col[5], y + 10);
    x.fillText(s.due_date ? fmtDate(s.due_date).replace(/ \d{4}$/, '') : '—', col[6], y + 10);
    x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.moveTo(M, y + h); x.lineTo(W - M, y + h); x.stroke();
    y += h; shown++;
  }
  if (!ordered.length) { x.fillStyle = SOFT; font(24); x.fillText('No steps on this pipeline yet.', col[0], y + 16); y += 56; }
  x.strokeStyle = LINE; x.lineWidth = 2; x.strokeRect(M, top, W - 2 * M, y - top);
  if (shown < ordered.length) { x.fillStyle = SOFT; font(21); x.fillText(`${ordered.length - shown} more step${ordered.length - shown === 1 ? '' : 's'} did not fit on this page.`, M, y + 10); y += 36; }
  if (p.notes && y + 70 < limit + 60) { x.fillStyle = SOFT; font(22, 600); x.fillText('NOTE', M, y + 18); x.fillStyle = INK; font(23); x.fillText(fit(x, p.notes.replace(/\s+/g, ' '), W - 2 * M - 90), M + 90, y + 17); }
  // Sign-off
  const fy = H - M - 120;
  x.strokeStyle = INK; x.lineWidth = 2;
  ([[M, 'Prepared by'], [W / 2 + 20, 'Checked by']] as [number, string][]).forEach(([fx, label]) => {
    x.beginPath(); x.moveTo(fx, fy + 60); x.lineTo(fx + W / 2 - M - 20, fy + 60); x.stroke();
    x.fillStyle = SOFT; font(22); x.fillText(label, fx, fy + 70);
  });
  x.fillStyle = SOFT; font(19); x.fillText(`Made in DailyOffice · Flow F-${p.flow_number}`, M, H - M - 8);
  return c;
}

/** Build the card and hand it over: the share sheet on a phone, a download on a computer. False = the user closed the share sheet. */
export async function shareFlowCard(p: FlowPipeline, steps: FlowStep[], links: Record<string, LinkInfo>, sz: SkuSizes): Promise<boolean> {
  const [, photo] = await Promise.all([loadLogo(), p.sku ? skuBigPhoto(p.sku).then(u => (u ? loadForCanvas(u) : null)).catch(() => null) : Promise.resolve(null)]);
  const canvas = drawFlowCard(p, steps, links, sz, photo);
  const jpeg = await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Could not draw the flow card'))), 'image/jpeg', 0.92));
  return downloadFile(jpegToPdf(new Uint8Array(await jpeg.arrayBuffer()), W, H), exportName('Flow card', [`F-${p.flow_number}`, p.sku || ''], 'pdf'));
}
