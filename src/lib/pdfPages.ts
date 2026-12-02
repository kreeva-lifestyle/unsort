// Render a PDF the user picked (a courier label from a marketplace) into
// page images the print templates can place: one PNG per page at label
// resolution, with the page's size in inches and its text (for the AWB
// number in titles). pdf.js is loaded on first use only — it is ~1 MB and
// nothing else in the app needs it.
import { logSwallowed } from './errorLogger';

export interface PdfPageImage {
  dataUrl: string;
  widthIn: number;
  heightIn: number;
  text: string;
}

// Browsers before Safari 17.4 / Chrome 119 lack this; pdf.js 4 calls it.
const P = Promise as PromiseConstructor & { withResolvers?: () => unknown };
if (typeof P.withResolvers !== 'function') {
  P.withResolvers = function withResolvers<T>() {
    let resolve!: (v: T | PromiseLike<T>) => void, reject!: (e?: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
}

const MAX_PIXELS = 12_000_000; // iOS canvas ceiling, with room to spare

/** The printed part of a drawn page — the box round every non-white pixel, found on a quarter-size copy so a phone
 *  scans 1/16 of the pixels — widened by `pad`; null for a blank page. */
function inkBox(canvas: HTMLCanvasElement, pad: number): { x: number; y: number; w: number; h: number } | null {
  const k = 4, sw = Math.ceil(canvas.width / k), sh = Math.ceil(canvas.height / k);
  const small = document.createElement('canvas'); small.width = sw; small.height = sh;
  const sc = small.getContext('2d'); if (!sc) return null;
  sc.drawImage(canvas, 0, 0, sw, sh);
  const px = sc.getImageData(0, 0, sw, sh).data;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y * sw + x) * 4;
    if (px[i] < 240 || px[i + 1] < 240 || px[i + 2] < 240) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  const X0 = Math.max(0, x0 * k - pad), Y0 = Math.max(0, y0 * k - pad);
  const X1 = Math.min(canvas.width, (x1 + 1) * k + pad), Y1 = Math.min(canvas.height, (y1 + 1) * k + pad);
  return { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 };
}

/** Every page of `file` as a PNG at `dpi` (lower when a page would exceed the canvas limit). With `trim`, each page is
 *  cut to its printed part (a label printed at the top of an A4 sheet comes out as just the label) and a blank page is
 *  left out. `hide` (not global) paints over every line of the page's text it matches, before the cut — "Page 1 of 1"
 *  under a sticker. */
export async function renderPdfPages(file: File, dpi = 300, opts: { trim?: boolean; hide?: RegExp } = {}): Promise<PdfPageImage[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: PdfPageImage[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const widthIn = base.width / 72, heightIn = base.height / 72;
      const fit = Math.min(dpi, Math.sqrt(MAX_PIXELS / (widthIn * heightIn)));
      const vp = page.getViewport({ scale: fit / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This device could not draw the label');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      let text = '';
      try {
        const items = (await page.getTextContent()).items.flatMap(it => ('str' in it ? [it] : []));
        text = items.map(it => it.str).join(' ');
        for (const it of opts.hide ? items.filter(t => opts.hide?.test(t.str)) : []) {
          // The line's box on the canvas: its baseline point, font height and width, with a little room round it.
          const [, , c, d, e, f] = pdfjs.Util.transform(vp.transform, it.transform);
          const h = Math.hypot(c, d), w = it.width * vp.scale, m = h * 0.3;
          ctx.fillStyle = '#fff'; ctx.fillRect(e - m, f - h - m, w + 2 * m, h * 1.3 + 2 * m);
        }
      } catch (e) { logSwallowed('pdf text', e); }
      page.cleanup();
      if (!opts.trim) { out.push({ dataUrl: canvas.toDataURL('image/png'), widthIn, heightIn, text }); continue; }
      const box = inkBox(canvas, Math.round(fit * 0.06));
      if (!box) continue;
      const cut = document.createElement('canvas'); cut.width = box.w; cut.height = box.h;
      const cctx = cut.getContext('2d');
      if (!cctx) throw new Error('This device could not draw the label');
      cctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      out.push({ dataUrl: cut.toDataURL('image/png'), widthIn: box.w / fit, heightIn: box.h / fit, text });
    }
  } finally {
    await doc.destroy();
  }
  return out;
}
