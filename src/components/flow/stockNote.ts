// The "Ready stock note" for the warehouse (owner, 7 Dec 2026: "each ready
// stock should have share option with PDF containing date, sku and necessary
// details for the warehouse dept"). One A4 page: the design (SKU, name, flow
// number, sizes, photo), how much is in stock against the plan, every lot
// with its date, quantity, note and who entered it, and a line for the
// warehouse to sign. Shared through the phone's share sheet; downloaded on a
// computer. Printed colours are literals — this is a document, not the app.
import { loadLogo, drawLogo } from '../../lib/brandLogo';
import { flowUnit } from './flowModel';
import { skuBigPhoto } from '../../lib/skuThumbs';
import { downloadFile } from '../../lib/downloadFile';
import { exportName } from '../../lib/exportName';
import { loadForCanvas } from '../minis/costing/costingShare';
import { jpegToPdf } from './stockNotePdf';
import { fmtDate, stockTotal, todayIST } from './flowStock';
import { bySize, type SkuSizes } from './flowSizes';
import type { FlowPipeline, FlowStep, FlowStockEntry } from '../../types/flow';

export const W = 1240, H = 1754, M = 70;
const MAX_ROWS = 26;
export const INK = '#111827', SOFT = '#6b7280', LINE = '#d1d5db', BAND = '#f3f4f6';
const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

export function drawStockNote(p: FlowPipeline, step: FlowStep, rows: FlowStockEntry[], names: Record<string, string>, photo: HTMLImageElement | null, sz: SkuSizes = { sizes: [], label: '', parts: [] }): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  const font = (px: number, weight = 400) => { x.font = `${weight} ${px}px Inter, Arial, sans-serif`; };
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  x.textBaseline = 'top';
  // Header
  drawLogo(x, M, M, 72);
  x.fillStyle = INK; x.textAlign = 'right'; font(40, 700); x.fillText('READY STOCK NOTE', W - M, M);
  x.fillStyle = SOFT; font(24); x.fillText(`Date: ${fmtDate(todayIST())}`, W - M, M + 52);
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
  const unit = flowUnit(step.unit) || 'pcs';
  const facts: [string, string][] = [['Flow', `F-${p.flow_number}`], ['Step', step.title || 'Ready stock'], ...(sz.label ? [['Type', sz.label] as [string, string]] : []), ...(p.sizes ? [['Plan', p.sizes] as [string, string]] : [])];
  facts.forEach(([k, v], i) => {
    x.fillStyle = SOFT; font(22); x.fillText(k, M, y + 152 + i * 34);
    x.fillStyle = INK; font(24, 500); x.fillText(fit(x, v, textW - 110), M + 110, y + 151 + i * 34);
  });
  y += Math.max(PH, 152 + facts.length * 34) + 34;
  // In stock against the plan
  const total = stockTotal(rows), plan = Number(step.qty_planned) || Number(p.pieces) || 0;
  const tiles: [string, string][] = [['In stock so far', `${n(total)} ${unit}`], ['Planned', plan ? `${n(plan)} ${unit}` : '—'], ['Still to come', plan ? `${n(Math.max(0, plan - total))} ${unit}` : '—']];
  const tw = (W - 2 * M - 40) / 3;
  tiles.forEach(([k, v], i) => {
    const tx = M + i * (tw + 20);
    x.fillStyle = BAND; x.fillRect(tx, y, tw, 118);
    x.fillStyle = SOFT; font(22, 600); x.fillText(k.toUpperCase(), tx + 20, y + 18);
    x.fillStyle = INK; font(44, 700); x.fillText(v, tx + 20, y + 52);
  });
  y += 140;
  const split = bySize(rows, sz.sizes);
  if (split) { x.fillStyle = SOFT; font(22, 600); x.fillText('IN STOCK BY SIZE', M, y); x.fillStyle = INK; font(26, 600); x.fillText(fit(x, split, W - 2 * M - 250), M + 250, y - 3); y += 44; }
  y += 12;
  // The lots
  const shown = rows.slice(-MAX_ROWS), hidden = rows.length - shown.length;
  const col = [M + 16, M + 86, M + 290, M + 410, M + 590, W - M - 250];
  x.fillStyle = INK; x.fillRect(M, y, W - 2 * M, 46);
  x.fillStyle = '#ffffff'; font(21, 600);
  ['#', 'DATE', 'SIZE', 'QUANTITY', 'NOTE', 'ENTERED BY'].forEach((h, i) => x.fillText(h, col[i], y + 13));
  y += 46;
  if (!shown.length) { x.fillStyle = SOFT; font(24); x.fillText('Nothing has reached ready stock yet.', col[0], y + 16); y += 56; }
  shown.forEach((r, i) => {
    if (i % 2) { x.fillStyle = BAND; x.fillRect(M, y, W - 2 * M, 44); }
    x.fillStyle = INK; font(23);
    x.fillText(String(hidden + i + 1), col[0], y + 11);
    x.fillText(fmtDate(r.entry_date), col[1], y + 11);
    x.fillText(fit(x, r.size || '—', 110), col[2], y + 11);
    font(23, 700); x.fillText(`${n(Number(r.qty))} ${unit}`, col[3], y + 11);
    font(23); x.fillText(fit(x, r.note || '—', col[5] - col[4] - 20), col[4], y + 11);
    x.fillStyle = SOFT; x.fillText(fit(x, r.entered_by || (r.created_by && names[r.created_by]) || '—', 240), col[5], y + 11);
    y += 44;
  });
  x.strokeStyle = LINE; x.lineWidth = 2; x.strokeRect(M, y - 44 * Math.max(shown.length, 1) - (shown.length ? 0 : 12), W - 2 * M, 44 * Math.max(shown.length, 1) + (shown.length ? 0 : 12));
  if (hidden > 0) { x.fillStyle = SOFT; font(21); x.fillText(`${hidden} earlier lot${hidden === 1 ? '' : 's'} not shown — the total above counts them.`, M, y + 12); }
  // Sign-off
  const fy = H - M - 120;
  x.strokeStyle = INK; x.lineWidth = 2;
  [[M, 'Received by (warehouse)'], [W / 2 + 20, 'Date and time']].forEach(([fx, label]) => {
    x.beginPath(); x.moveTo(fx as number, fy + 60); x.lineTo((fx as number) + W / 2 - M - 20, fy + 60); x.stroke();
    x.fillStyle = SOFT; font(22); x.fillText(label as string, fx as number, fy + 70);
  });
  x.fillStyle = SOFT; font(19); x.fillText(`Made in DailyOffice · Flow F-${p.flow_number}`, M, H - M - 8);
  return c;
}

/** Build the note and hand it over: the share sheet on a phone, a download on a computer. False = the user closed the share sheet. */
export async function shareStockNote(p: FlowPipeline, step: FlowStep, rows: FlowStockEntry[], names: Record<string, string>, sz?: SkuSizes): Promise<boolean> {
  const [, photo] = await Promise.all([loadLogo(), p.sku ? skuBigPhoto(p.sku).then(u => (u ? loadForCanvas(u) : null)).catch(() => null) : Promise.resolve(null)]);
  const canvas = drawStockNote(p, step, rows, names, photo, sz);
  const jpeg = await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Could not draw the stock note'))), 'image/jpeg', 0.92));
  const pdf = jpegToPdf(new Uint8Array(await jpeg.arrayBuffer()), W, H);
  return downloadFile(pdf, exportName('Ready stock', [p.sku || `F-${p.flow_number}`, todayIST()], 'pdf'));
}
