// Smart merge of fabric names (owner, 27 Dec 2026: "Use of smart merge. Maybe
// there can be spelling mistakes"). One fabric gets typed many ways on
// purchase orders: "Micro", "MICRO -", "Black Micro"; "Fendi" / "Fendy";
// "Kanjeevaram" / "Orange Kanjivaram"; "Butterfly" / "Butterfly net". The
// analysis counts each as one fabric. Every rule only joins two names that
// are both in the data:
//   1. case, spaces, punctuation and a plural S never count ("MICRO -" =
//      "Micro", "A.B Tex" = "AB TEX", "Sample Fabrics" = "Sample Fabric");
//   2. a spelling slip: the same consonants in the same order and at most a
//      letter or two apart (KANJEEVARAM ~ KANJIVARAM, FENDI ~ FENDY);
//   3. a colour word in front or behind ("Black Micro" is Micro in black)
//      when the rest is a fabric of its own;
//   4. a generic word at the end ("Butterfly net" ~ "Butterfly");
//   5. names the owner says are one cloth: Lining, Inner and Micro (fabricSynonyms).
// A name of digits only ("132") is a shade code typed in the name box: it is
// listed, never joined. Every join is shown on the screen with its reason,
// and a name marked "keep separate" (fabric_name_merges.keep) never joins.

import { SYNONYMS } from '../fabricSynonyms';

export type JoinReason = 'spelling' | 'colour' | 'extra word' | 'same fabric';
export interface Join { family: string; variant: string; reason: JoinReason; meters: number }
export interface Merge {
  /** The family key of a name as typed ('' for a blank name). */
  familyOf: (raw: string | null | undefined) => string;
  /** "BUTTERFLY NET" → "Butterfly Net": the most-bought spelling of the family. */
  label: (family: string) => string;
  joins: Join[];
  /** Digit-only names (a shade code typed as the fabric name). */
  codes: string[];
}

export const cleanName = (s: string | null | undefined): string => (s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const title = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
const COLOURS = new Set(['BLACK', 'WHITE', 'OFF', 'RED', 'MAROON', 'PINK', 'BABY', 'ROSE', 'ORANGE', 'YELLOW', 'MUSTARD', 'GREEN', 'BOTTLE',
  'PISTA', 'MINT', 'BLUE', 'NAVY', 'SKY', 'ROYAL', 'PURPLE', 'WINE', 'MAGENTA', 'PEACH', 'CREAM', 'BEIGE', 'BROWN', 'COFFEE', 'GREY', 'GRAY',
  'SILVER', 'GOLD', 'GOLDEN', 'RANI', 'LEMON', 'TEAL', 'LAVENDER', 'LILAC', 'CHIKU', 'RUST', 'OLIVE', 'LIGHT', 'DARK']);
const GENERIC_TAIL = new Set(['NET', 'FABRIC', 'CLOTH', 'MATERIAL']);

/** First letter, then the consonants with doubles collapsed: KANJEEVARAM and KANJIVARAM both give KNJVRM. */
const skeleton = (w: string) => (w[0] + w.slice(1).replace(/[AEIOUY]/g, '')).replace(/(.)\1+/g, '$1');

function lev(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const wordsAlike = (a: string, b: string) => {
  if (a === b) return true;
  if (/\d/.test(a) || /\d/.test(b) || Math.min(a.length, b.length) < 4) return false;
  return skeleton(a) === skeleton(b) && lev(a, b) <= (Math.max(a.length, b.length) >= 8 ? 2 : 1);
};
const namesAlike = (a: string[], b: string[]) => a.length === b.length && a.every((w, i) => wordsAlike(w, b[i]));
const singular = (w: string) => (w.length >= 5 && w.endsWith('S') && !w.endsWith('SS') ? w.slice(0, -1) : w);
const wordsOf = (clean: string) => clean.split(' ').map(singular);
/** Two cleaned names that are one name: the same letters without spaces, or the same words give or take a slip. */
export const alike = (a: string, b: string): boolean =>
  a === b || (!!a && a.replace(/ /g, '') === b.replace(/ /g, '')) || namesAlike(wordsOf(a), wordsOf(b));

/** The name without colour words at either end; '' when nothing else is left. */
function withoutColour(words: string[]): string[] {
  let s = 0, e = words.length;
  while (s < e && COLOURS.has(words[s])) s++;
  while (e > s && COLOURS.has(words[e - 1])) e--;
  return s === 0 && e === words.length ? words : words.slice(s, e);
}

export function buildMerge(names: { raw: string | null | undefined; meters: number }[], keep: ReadonlySet<string>): Merge {
  const meters = new Map<string, number>();
  for (const n of names) { const c = cleanName(n.raw); if (c) meters.set(c, (meters.get(c) ?? 0) + n.meters); }
  const all = [...meters.keys()];
  const codes = all.filter(n => /^[0-9 ]+$/.test(n));
  const live = all.filter(n => !codes.includes(n));
  const parent = new Map(all.map(n => [n, n]));
  const find = (n: string): string => { let r = n; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(n, r); return r; };
  const reason = new Map<string, JoinReason>();
  const join = (a: string, b: string, why: JoinReason) => {
    if (keep.has(a) || keep.has(b)) return;
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    parent.set(rb, ra);
    for (const n of [a, b]) if (!reason.has(n)) reason.set(n, why);
  };
  const words = new Map(live.map(n => [n, wordsOf(n)]));
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j], wa = words.get(a)!, wb = words.get(b)!;
    if (alike(a, b)) { join(a, b, 'spelling'); continue; }
    // Rule 4: "BUTTERFLY NET" = "BUTTERFLY" + a generic word, when the short one is a real name of its own.
    const [lng, sht] = wa.length > wb.length ? [wa, wb] : [wb, wa];
    if (lng.length === sht.length + 1 && GENERIC_TAIL.has(lng[lng.length - 1]) && !GENERIC_TAIL.has(sht[0]) && sht.join('').length >= 4 && namesAlike(lng.slice(0, -1), sht)) join(a, b, 'extra word');
  }
  // Rule 5: names that are one cloth (fabricSynonyms: Lining, Inner and Micro).
  for (const g of SYNONYMS) { const here = live.filter(n => g.includes(n)); for (const n of here.slice(1)) join(here[0], n, 'same fabric'); }
  // Rule 3: a colour word around a name that is a fabric of its own.
  for (const n of live) {
    const rest = withoutColour(words.get(n)!);
    if (!rest.length || rest.length === words.get(n)!.length) continue;
    const base = live.find(o => o !== n && namesAlike(words.get(o)!, rest));
    if (base) join(base, n, 'colour');
  }
  // Each family is named after its most-bought spelling.
  const best = new Map<string, string>();
  for (const n of all) {
    const r = find(n), cur = best.get(r);
    if (!cur || (meters.get(n)! > meters.get(cur)!) || (meters.get(n) === meters.get(cur) && n.length < cur.length)) best.set(r, n);
  }
  const familyOf = (raw: string | null | undefined) => { const c = cleanName(raw); return c ? best.get(find(c)) ?? c : ''; };
  const joins: Join[] = all.filter(n => familyOf(n) !== n)
    .map(n => ({ family: familyOf(n), variant: n, reason: reason.get(n) ?? 'spelling', meters: meters.get(n)! }))
    .sort((x, y) => x.family.localeCompare(y.family) || y.meters - x.meters);
  return { familyOf, label: f => (f ? title(f) : 'No name'), joins, codes };
}
