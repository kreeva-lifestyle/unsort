// Words for the floor screens. Tailor, cutting master and QC read Hindi
// (owner, 7 Dec 2026); ready stock reads English, as drawn. Design codes,
// F-numbers, sizes and digits stay as they are; a piece name comes from this
// fixed list (the master sheet's pieces) and falls back to the sheet's own
// word; people's names and notes show the way admin typed them.
import { friendlyError } from '../../../lib/friendlyError';
import { floorRefusal } from './floorApi';
import type { FloorKind } from '../../../types/flow';

export type Lang = 'hi' | 'en';
export const langOf = (kind: FloorKind): Lang => (kind === 'stock' ? 'en' : 'hi');

// [one, many] — the many form is what follows a number ("6 लहंगे").
const PIECES: Record<string, [string, string]> = {
  LEHENGA: ['लहंगा', 'लहंगे'], BLOUSE: ['ब्लाउज़', 'ब्लाउज़'], DUPATTA: ['दुपट्टा', 'दुपट्टे'], TOP: ['टॉप', 'टॉप'],
  BOTTOM: ['बॉटम', 'बॉटम'], SAREE: ['साड़ी', 'साड़ियाँ'], KURTA: ['कुर्ता', 'कुर्ते'], 'BLOUSE PIECE': ['ब्लाउज़ पीस', 'ब्लाउज़ पीस'],
  BELT: ['बेल्ट', 'बेल्ट'], GOWN: ['गाउन', 'गाउन'], PALAZZO: ['प्लाज़ो', 'प्लाज़ो'], JACKET: ['जैकेट', 'जैकेट'],
  KURTI: ['कुर्ती', 'कुर्तियाँ'], SHARARA: ['शरारा', 'शरारे'], PANT: ['पैंट', 'पैंट'], DRESS: ['ड्रेस', 'ड्रेस'],
  SKIRT: ['स्कर्ट', 'स्कर्ट'], JUMPSUIT: ['जंपसूट', 'जंपसूट'], SHIRT: ['शर्ट', 'शर्ट'], SHRUG: ['श्रग', 'श्रग'],
  BLAZER: ['ब्लेज़र', 'ब्लेज़र'], 'CROP TOP': ['क्रॉप टॉप', 'क्रॉप टॉप'], INNER: ['इनर', 'इनर'], CAPE: ['केप', 'केप'],
  DUNGAREE: ['डंगरी', 'डंगरी'], GHARARA: ['ग़रारा', 'ग़रारे'], SALWAR: ['सलवार', 'सलवार'], KAMEEZ: ['कमीज़', 'कमीज़'],
  PETTICOAT: ['पेटीकोट', 'पेटीकोट'], KOTI: ['कोटी', 'कोटियाँ'], CHOLI: ['चोली', 'चोलियाँ'],
};
const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

/** A piece's name: "लहंगा" / "Lehenga"; '' (no piece) = the whole set. `many` = the form after a number. */
export function piece(component: string | null | undefined, lang: Lang, many = false): string {
  const c = (component || '').trim().toUpperCase();
  if (!c) return lang === 'hi' ? (many ? 'पूरे सेट' : 'पूरा सेट') : many ? 'whole sets' : 'Whole set';
  if (lang === 'en') return title(c);
  return PIECES[c]?.[many ? 1 : 0] ?? c;
}
/** "6 लहंगे" / "6 Lehenga". */
export const count = (qty: number, component: string | null | undefined, lang: Lang): string => `${num(qty)} ${piece(component, lang, true)}`;
export const num = (v: number): string => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "7 दिसंबर 2026" / "7 Dec 2026"; without the year when `short`. */
export function day(d: string | null | undefined, lang: Lang, short = false): string {
  if (!d) return '';
  const [y, m, dd] = d.slice(0, 10).split('-').map(Number);
  return `${dd} ${(lang === 'hi' ? HI_MONTHS : EN_MONTHS)[m - 1]}${short ? '' : ` ${y}`}`;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
/** "16 दिसंबर तक · 9 दिन बाकी" — late: "… · 2 दिन देर". '' when there is no date. */
export function dueLine(due: string | null, today: string, lang: Lang): { text: string; late: boolean } {
  if (!due) return { text: '', late: false };
  const left = daysBetween(today, due);
  if (lang === 'en') return { text: `due ${day(due, 'en', true)}${left < 0 ? ` · ${-left} d late` : left === 0 ? ' · today' : ` · ${left} d left`}`, late: left < 0 };
  return { text: `${day(due, 'hi', true)} तक · ${left < 0 ? `${-left} दिन देर` : left === 0 ? 'आज' : `${left} दिन बाकी`}`, late: left < 0 };
}

export const KIND_LABEL: Record<FloorKind, { hi: string; en: string; does: string }> = {
  tailor: { hi: 'दर्ज़ी', en: 'Tailor', does: 'sees what to stitch' },
  cutting: { hi: 'कटिंग मास्टर', en: 'Cutting master', does: 'enters what he cut' },
  qc: { hi: 'QC जाँच', en: 'QC & finish', does: 'counts the good pieces' },
  stock: { hi: 'Ready stock', en: 'Ready stock', does: 'adds lots to stock' },
};

export const STATUS_HI = { planned: 'शुरू नहीं हुआ', active: 'चालू', done: 'पूरा', blocked: 'अटका' } as const;

const SAID: Record<string, (d: Record<string, string | number | null>) => [hi: string, en: string]> = {
  not_allowed: () => ['यह आपके लिए नहीं खुला है। लॉग आउट करके नंबर और पिन फिर डालें, या एडमिन से पूछें।', 'This is not open for you. Log out and sign in again, or ask admin.'],
  signed_out: () => ['यह फ़ोन लॉग आउट हो गया है। नंबर और पिन फिर डालें।', 'This phone was signed out. Sign in again with the number and PIN.'],
  step_closed: () => ['यह काम अब बंद हो गया है। पीछे जाकर फिर देखें।', 'This job is closed now. Go back and look again.'],
  future_date: () => ['तारीख़ आगे की नहीं हो सकती।', 'The date cannot be in the future.'],
  nothing: () => ['कितने हैं, यह लिखें।', 'Enter how many.'],
  giver: () => ['किसने दिया, यह चुनें — दर्ज़ी, जॉब वर्कर या स्टोर।', 'Choose who gave them — the tailor, the job worker or the store.'],
  component: () => ['जो पीस आया उसे चुनें।', 'Tap the piece that came in.'],
  reason: () => ['क्या दिक्कत है, यह चुनें।', 'Choose what the problem is.'],
  size_needed: () => ['हर साइज़ के नीचे लिखें कि कितने हैं।', 'Enter the pieces under their size.'],
  not_current: d => [d.name ? `${d.name} अभी F-${d.number} ${d.sku} पर हैं। पहले वह पूरा होगा।` : 'पहले ऊपर वाला काम पूरा करें।',
    d.name ? `${d.name} is on F-${d.number} ${d.sku}. That comes first.` : 'Finish the job at the top first.'],
  no_card_size: d => [d.size ? `${d.name} के काम में साइज़ ${d.size} नहीं है।` : 'हर साइज़ के नीचे लिखें कि कितने आए।',
    d.size ? `${d.name}'s card has no size ${d.size}.` : 'Enter how many came in, under each size.'],
  over_card: d => [`${d.name} के काम में ${d.size ? `${d.size} के ` : ''}सिर्फ़ ${num(Number(d.have))} हैं। आपने ${num(Number(d.typed))} लिखे। ${num(Number(d.have))} या कम लिखें, या एडमिन से उनका काम बदलवाएँ।`,
    `${d.name}'s card has only ${num(Number(d.have))}${d.size ? ` in ${d.size}` : ''}. You typed ${num(Number(d.typed))}. Type ${num(Number(d.have))} or less, or ask admin to change the card.`],
  over_cut: d => [`कटिंग में ${d.size ? `${d.size} के ` : ''}अभी ${count(Number(d.cut), String(d.piece ?? ''), 'hi')} ही लिखे हैं${Number(d.got) > 0 ? `, और ${num(Number(d.got))} पहले आ चुके हैं` : ''}। आपने ${num(Number(d.typed))} लिखे। पहले कटिंग मास्टर से कटिंग लिखवाएँ, या कम लिखें।`,
    `Only ${count(Number(d.cut), String(d.piece ?? ''), 'en')}${d.size ? ` in ${d.size}` : ''} are entered as cut so far${Number(d.got) > 0 ? `, and ${num(Number(d.got))} are already received` : ''}. You typed ${num(Number(d.typed))}. Ask the cutting master to enter the cutting first, or type fewer.`],
  over_size: d => [`साइज़ ${d.size} में सिर्फ़ ${num(Number(d.can))} जा सकते हैं। आपने ${num(Number(d.typed))} लिखे।`,
    `Only ${num(Number(d.can))} can go in size ${d.size}. You typed ${num(Number(d.typed))}.`],
};

/** One of the server's refusals in the screen's language — also used to say it before asking the server. */
export const refusal = (key: string, d: Record<string, string | number | null>, lang: Lang): string =>
  (SAID[key]?.(d) ?? ['सेव नहीं हुआ। फिर कोशिश करें।', 'Not saved. Try again.'])[lang === 'hi' ? 0 : 1];

/** What to show when a floor action fails: the server's refusal in the screen's language, "no internet" said
 *  plainly, anything else in the app's usual words. */
export function floorSaid(e: unknown, lang: Lang): string {
  const r = floorRefusal(e);
  if (r) return refusal(r.key, r.d, lang);
  const plain = friendlyError(e);
  if (lang === 'en') return plain;
  if (/network|connection/i.test(plain)) return 'सेव नहीं हुआ। इंटरनेट नहीं है। आपका लिखा स्क्रीन पर ही है। कुछ नहीं खोया।';
  return `नहीं हो पाया। फिर कोशिश करें। (${plain})`;
}
