// The important notes in Gujarati at the end of an embroidery job's paper
// (owner, 27 Dec 2026: "add an important notes in PDF if Jobwork>embroidery
// but in Gujarati … you can also correct from your side too"). The owner's
// five points, written out in Gujarati script. The paper is drawn on a
// canvas, which uses a web font only once it has loaded: loadGujaratiFont()
// brings Noto Sans Gujarati in before an embroidery paper is drawn (only
// then, so the rest of the app does not carry it). If it cannot load in
// time, the phone's own Gujarati face is used.
import { C, W, PAD, SANS, type Doc } from './jobworkDoc';
import { logSwallowed } from '../../lib/errorLogger';

export const GU_FONT = `'Noto Sans Gujarati', ${SANS}`;
const TITLE = 'મહત્ત્વની સૂચનાઓ';
export const GU_NOTES = [
  'પ્રોગ્રામ મશીનમાં લગાવતી વખતે શેઠે જાતે મશીન પર હાજર રહેવું, અને ફ્રેમનો ફોટો અમને મોકલવો.',
  'જોબવર્કમાં કોઈ પણ પ્રકારની ભૂલ કે ખામી રહેશે, તો તેની જવાબદારી તમારી રહેશે.',
  'અલ્ટર હોય તો તે કરાવીને જ માલ આપવો. જો અલ્ટર અમારે કરવું પડશે, તો તેનો જે ચાર્જ થશે તે તમારા બિલમાંથી બાદ કરવામાં આવશે.',
  'જોબવર્કનો માલ જમા કરાવતી વખતે ચલણ આપવું ફરજિયાત છે. ચલણ વગર માલ જમા કરાવવો નહીં — ચલણ વગરનો માલ જમા લેવામાં આવશે નહીં.',
  'જોબવર્કના માલનું ચેકિંગ કરવામાં 7 થી 10 દિવસ લાગી શકે છે; તે અમારા ચેકિંગના કામના ભાર પર આધાર રાખે છે.',
];

let loading: Promise<void> | null = null;
/** Brings the Gujarati face in (once per page), waiting at most about 3 seconds. Never throws. */
export function loadGujaratiFont(): Promise<void> {
  if (!loading) {
    loading = new Promise<void>(done => {
      const give = window.setTimeout(done, 3000);
      const ready = () => {
        Promise.all(['400', '700'].map(w => document.fonts.load(`${w} 13px 'Noto Sans Gujarati'`, 'ગુજરાતી')))
          .catch(e => logSwallowed('Gujarati font for the job paper', e))
          .finally(() => { window.clearTimeout(give); done(); });
      };
      if (document.getElementById('gu-font')) { ready(); return; }
      const l = document.createElement('link');
      l.id = 'gu-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;700&display=swap';
      l.onload = ready;
      l.onerror = () => { logSwallowed('Gujarati font for the job paper', new Error('stylesheet did not load')); window.clearTimeout(give); done(); };
      document.head.appendChild(l);
    });
  }
  return loading;
}

/** A line of Gujarati text broken at spaces to fit `maxW` points, measured in the face it is drawn in. */
function wrap(s: string, size: number, weight: number, maxW: number): string[] {
  const m = document.createElement('canvas').getContext('2d');
  if (!m) return [s];
  m.font = `${weight} ${size}px ${GU_FONT}`;
  return s.split(/\s+/).filter(Boolean).reduce<string[]>((out, w) => {
    const last = out[out.length - 1];
    if (last !== undefined && m.measureText(`${last} ${w}`).width <= maxW) { out[out.length - 1] = `${last} ${w}`; return out; }
    return [...out, w];
  }, []);
}

/** The notes block: a heading, then the points numbered, each wrapped in full. */
export function guNotes(doc: Doc) {
  const numX = PAD + 12, textX = PAD + 34, maxW = W - PAD - 12 - textX;
  doc.y += 30; doc.text(TITLE, PAD, 15, 700, C.ink, 'left', W - 2 * PAD, GU_FONT);
  doc.y += 10; doc.rule(C.ink);
  GU_NOTES.forEach((note, i) => {
    wrap(note, 13, 400, maxW).forEach((line, k) => {
      doc.y += k ? 20 : 26;
      if (!k) doc.text(`${i + 1}.`, numX, 13, 700, C.ink, 'left', 20);
      doc.text(line, textX, 13, 400, C.ink, 'left', maxW + 4, GU_FONT);
    });
  });
  doc.y += 12;
}
