// Indya's barcode sticker on the LabelMaker sticker, 4 × 6 in (owner,
// 2 Dec 2026: "use the sample label to convert; the sticker size will be like
// label maker"). Indya's "Barcode Stickers - A4 & Thermal" PDF prints one
// sticker at the top of each page — the product block with the SKU barcode,
// MRP, size and maker, then the order block with its own barcode. Each page is
// drawn at 300 dpi exactly as Indya made it and cut to the printed part
// (renderPdfPages with trim), then fitted to the sticker's width, upright: the
// barcodes keep their proportions, so they scan as printed. This replaces the
// old reader that rebuilt Indya's earlier 4-per-page labels on 1.97 × 2.97 in.
import { escHtml } from '../../../lib/escape';
import type { PdfPageImage } from '../../../lib/pdfPages';

/** The sticker, in inches — the same roll as LabelMaker's courier labels. */
export const STICKER = { width: 4, height: 6 };
const PAD = 0.1;

/** Indya's "Page 1 of 1" under each sticker: painted out before the cut (owner, 2 Dec 2026: "remove page 1 of 1"). */
export const PAGE_LINE = /^\s*Page\s+\d+\s+of\s+\d+\s*$/i;

/** The order numbers on the stickers ("Order No : 2886571"), for the print title. */
export const orderNos = (pages: PdfPageImage[]): string[] =>
  [...new Set(pages.map(p => (p.text.match(/Order\s*No\s*:?\s*(\d{4,})/i) || [])[1]).filter((n): n is string => !!n))];

/** Whether a page reads like Indya's sticker (the product and the order blocks). */
export const looksIndya = (p: PdfPageImage): boolean => /Style\s*Code|Order\s*No/i.test(p.text);

/** One 4 × 6 in sticker per page, `copies` times each, back to back. */
export function indyaStickersHtml(pages: PdfPageImage[], copies: number, title: string): string {
  const n = Math.min(20, Math.max(1, Math.floor(copies) || 1));
  const card = (p: PdfPageImage) => {
    const scale = Math.min((STICKER.width - 2 * PAD) / p.widthIn, (STICKER.height - 2 * PAD) / p.heightIn);
    return `<div class="label"><img src="${p.dataUrl}" alt="" style="width:${(p.widthIn * scale).toFixed(3)}in;height:${(p.heightIn * scale).toFixed(3)}in"></div>`;
  };
  const body = pages.map(p => card(p).repeat(n)).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#fff}.label{width:${STICKER.width}in;height:${STICKER.height}in;padding:${PAD}in;display:flex;align-items:flex-start;justify-content:center;overflow:hidden;page-break-after:always;break-after:page}.label img{display:block}@media screen{.label{border:1px solid #ccc;margin:8px auto}}@media print{.label:last-child{page-break-after:auto;break-after:auto}}@page{size:${STICKER.width}in ${STICKER.height}in;margin:0}</style></head><body>${body}</body></html>`;
}
