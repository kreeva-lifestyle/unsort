// The important notes in Gujarati at the end of an embroidery job's paper
// (owner, 27 Dec 2026: "add an important notes in PDF if Jobwork>embroidery
// but in Gujarati … you can also correct from your side too"), drawn in the
// same box as the purchase order's Hindi notice (poRules: pale yellow, dark
// border, bold heading, numbered lines — owner, 27 Dec 2026: "make that
// important notice design just like PO notice design"). Fixed text: nothing
// typed by anyone goes into it.
// The paper is a canvas, which uses a web font only once it has loaded:
// loadGujaratiFont() brings the bundled Noto Sans Gujarati (public/fonts, as
// the PO notice bundles its Devanagari face) in before an embroidery paper is
// drawn. Without it the phone's own Gujarati face is used.
import { W, PAD, SANS, type Doc } from './jobworkDoc';
import { logSwallowed } from '../../lib/errorLogger';

export const GU_FONT = `'Noto Sans Gujarati', 'Nirmala UI', 'Shruti', 'Gujarati Sangam MN', ${SANS}`;
export const GU_NOTES_TITLE = 'મહત્ત્વની સૂચનાઓ';
export const GU_NOTES = [
  'પ્રોગ્રામ મશીનમાં લગાવતી વખતે શેઠે પોતે મશીન પર હાજર રહેવું અને ફ્રેમનો ફોટો અમને અવશ્ય મોકલવો.',
  'જોબવર્કમાં કોઈ પણ પ્રકારની ભૂલ કે ખામી આવશે, તો તેની જવાબદારી તમારી રહેશે.',
  'અલ્ટર હોય તો તે કરાવીને જ માલ આપવો. જો અલ્ટર અમારે કરાવવું પડશે, તો તેનો જે ખર્ચ થશે તે તમારા બિલમાંથી બાદ કરવામાં આવશે.',
  'જોબવર્કનો માલ જમા કરાવતી વખતે ચલણ આપવું ફરજિયાત છે. ચલણ વગરનો માલ જમા લેવામાં આવશે નહીં.',
  'જોબવર્કના માલનું ચેકિંગ કરવામાં 7 થી 10 દિવસ લાગી શકે છે; તે અમારા ચેકિંગના કામના ભાર પર આધાર રાખે છે.',
];

const fontUrl = (w: number) => `${window.location.origin}/fonts/noto-sans-gujarati-gujarati-${w}-normal.woff2`;
let fontLoad: Promise<void> | null = null;
/** Loads the bundled Gujarati face for the canvas, waiting at most about 3 seconds. Never throws. */
export function loadGujaratiFont(): Promise<void> {
  if (!fontLoad) {
    const load = Promise.all([400, 700].map(w => new FontFace('Noto Sans Gujarati', `url(${fontUrl(w)})`, { weight: String(w) }).load().then(f => { document.fonts.add(f); })))
      .then(() => undefined)
      .catch(e => { logSwallowed('Gujarati font for the job paper', e); fontLoad = null; });
    fontLoad = Promise.race([load, new Promise<void>(done => window.setTimeout(done, 3000))]);
  }
  return fontLoad;
}

// The PO notice's measures and colours (poRules.ts).
const FONT = `500 14px ${GU_FONT}`, TITLE = `700 14px ${GU_FONT}`, LINE = 22, PADX = 14, PADY = 12;

/** The notes laid out for a box `w` wide: each line with its x offset inside the box (a note's first line carries its
 *  number; the lines after it start under its text), and the box's height. Measured in the face they are drawn in. */
export function guNotesLayout(w: number): { lines: { s: string; dx: number }[]; h: number } {
  const ctx = document.createElement('canvas').getContext('2d');
  const lines: { s: string; dx: number }[] = [];
  GU_NOTES.forEach((note, i) => {
    const num = `${i + 1}. `;
    if (!ctx) { lines.push({ s: num + note, dx: 0 }); return; }
    ctx.font = FONT;
    const indent = ctx.measureText(num).width, max = w - PADX * 2 - indent;
    let cur = '', first = true;
    for (const word of note.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && ctx.measureText(next).width > max) { lines.push(first ? { s: num + cur, dx: 0 } : { s: cur, dx: indent }); first = false; cur = word; } else cur = next;
    }
    lines.push(first ? { s: num + cur, dx: 0 } : { s: cur, dx: indent });
  });
  return { lines, h: PADY * 2 + LINE * (lines.length + 1) };
}

/** The notes box across the page, as the PO draws its notice. */
export function guNotes(doc: Doc) {
  const x = PAD, w = W - 2 * PAD, { lines, h } = guNotesLayout(w);
  doc.y += 24;
  const y = doc.y;
  doc.ops.push(ctx => {
    ctx.save();
    ctx.fillStyle = '#FFFBEB'; ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left'; ctx.fillStyle = '#111827';
    ctx.font = TITLE; ctx.fillText(GU_NOTES_TITLE, x + PADX, y + PADY + 16);
    ctx.font = FONT;
    lines.forEach((l, i) => ctx.fillText(l.s, x + PADX + l.dx, y + PADY + 16 + LINE * (i + 1)));
    ctx.restore();
  });
  doc.y += h;
}
