// The two rules every purchase order tells its vendor, in Hindi (owner,
// 1 Dec 2026): "PO number is mandatory to be written in the bill" and "every
// PO should be exact in numbers — we do not want plus or minus". On the PO
// document (poPdf) and the PO picture (poImage). Fixed text: nothing typed by
// anyone goes into it.
export const PO_RULES_TITLE = 'ज़रूरी सूचना';
export const PO_RULES = [
  'बिल पर PO नंबर लिखना अनिवार्य है।',
  'हर PO की मात्रा बिल्कुल सही होनी चाहिए — हमें कम या ज़्यादा (प्लस-माइनस) नहीं चाहिए।',
];
/** Devanagari fonts first, so phones, PCs and printers pick one that has the letters. */
export const HINDI_FONTS = "'Noto Sans Devanagari','Nirmala UI','Mangal','Kohinoor Devanagari',sans-serif";

// The bundled Noto Sans Devanagari (public/fonts, as the tailor sheet uses it), so the lines look the same everywhere.
const fontUrl = (w: number) => `${window.location.origin}/fonts/noto-sans-devanagari-devanagari-${w}-normal.woff2`;
/** @font-face rules for an HTML document (a cloud printer fetches the font from the site). */
export const hindiFontFaces = (): string => [400, 700].map(w => `@font-face{font-family:'Noto Sans Devanagari';font-weight:${w};src:url(${fontUrl(w)}) format('woff2')}`).join('');
let fontLoad: Promise<void> | null = null;
/** Loads the font for a canvas picture; best effort — without it the phone's own Hindi font is used. */
export function loadHindiFont(): Promise<void> {
  if (!fontLoad) {
    fontLoad = Promise.all([400, 700].map(w => new FontFace('Noto Sans Devanagari', `url(${fontUrl(w)})`, { weight: String(w) }).load().then(f => { document.fonts.add(f); })))
      .then(() => undefined).catch(() => { fontLoad = null; });
  }
  return fontLoad;
}

/** The rules for the HTML document (its style: `.rules` in poPdf). */
export const poRulesHtml = (): string =>
  `<div class="rules"><b>${PO_RULES_TITLE}</b><ol>${PO_RULES.map(r => `<li>${r}</li>`).join('')}</ol></div>`;

const FONT = `500 14px ${HINDI_FONTS}`, TITLE = `700 14px ${HINDI_FONTS}`, LINE = 22, PADX = 14, PADY = 12;

/** The rules laid out for a canvas box `w` px wide: the lines to draw (long rules wrap) and the box's height. */
export function poRulesLayout(w: number): { lines: string[]; h: number } {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = FONT;
  const max = w - PADX * 2 - 18;
  const lines: string[] = [];
  PO_RULES.forEach((r, i) => {
    let cur = `${i + 1}. `;
    for (const word of r.split(' ')) {
      const next = cur.endsWith(' ') ? cur + word : `${cur} ${word}`;
      if (ctx.measureText(next).width > max && cur.trim() !== `${i + 1}.`) { lines.push(cur); cur = `    ${word}`; } else cur = next;
    }
    lines.push(cur);
  });
  return { lines, h: PADY * 2 + LINE * (lines.length + 1) };
}

/** Draws the rules box at (x, y), `w` wide, from poRulesLayout. */
export function drawPoRules(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, layout: { lines: string[]; h: number }) {
  ctx.save();
  ctx.fillStyle = '#FFFBEB'; ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.rect(x, y, w, layout.h); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = '#111827';
  ctx.font = TITLE; ctx.fillText(PO_RULES_TITLE, x + PADX, y + PADY + 16);
  ctx.font = FONT;
  layout.lines.forEach((l, i) => ctx.fillText(l, x + PADX, y + PADY + 16 + LINE * (i + 1)));
  ctx.restore();
}
