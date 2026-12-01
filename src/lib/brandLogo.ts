// The Arya Designs logo on the documents the app makes (owner, 1 Dec 2026:
// "add logo of arya designs in cash challan, PO and in almost all PDF").
// public/arya-designs-logo-doc.png is the full logo (public/arya-designs-logo.png,
// 1536 px wide) cut down to 600 px: plenty for print, small enough for a PDF
// sent on WhatsApp. HTML documents get it as an <img> with the site's full
// address, so it also shows when a cloud printer renders the page elsewhere;
// canvas pictures draw it once it has loaded and go out without it when it
// cannot load (the name is then written in text, as before). DailyWork only.
const PATH = '/arya-designs-logo-doc.png';
const url = () => new URL(PATH, window.location.origin).href;

/** The logo for an HTML document, `h` px tall (its width follows); `center` puts it in the middle of its line. */
export const logoHtml = (h = 54, center = false): string =>
  `<img src="${url()}" alt="Arya Designs" style="height:${h}px;width:auto;display:block${center ? ';margin:0 auto' : ''}">`;

let loaded: HTMLImageElement | null = null;
let loading: Promise<HTMLImageElement | null> | null = null;

/** Starts loading the logo for a canvas picture; resolves with it, or null when it cannot load. Call before drawing. */
export function loadLogo(): Promise<HTMLImageElement | null> {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) {
    loading = new Promise(resolve => {
      const img = new Image();
      img.onload = () => { loaded = img; resolve(img); };
      // Not cached as a failure: the next picture tries again.
      img.onerror = () => { loading = null; resolve(null); };
      img.src = url();
    });
  }
  return loading;
}

/** Draws the loaded logo `h` px tall at (x, y) — its right edge at x with align 'right' — and returns the width it took
 *  (0 when the logo has not loaded, so the caller can write the name instead). */
export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, align: 'left' | 'right' = 'left'): number {
  const img = loaded;
  if (!img || !img.naturalHeight) return 0;
  const w = Math.round((h * img.naturalWidth) / img.naturalHeight);
  ctx.drawImage(img, align === 'right' ? x - w : x, y, w, h);
  return w;
}
