// Fabric names that are one cloth (owner, 27 Dec 2026: "Lining / inner /
// micro are synonyms"). The first name of a group is the one it counts as.
// Used wherever a fabric name is matched: the PO form's costing suggestion,
// the Price Projector's evidence and Fabric analysis. Pure.
export const SYNONYMS: string[][] = [['MICRO', 'LINING', 'INNER']];

const clean = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/** The one name a fabric counts as: "Lining" → "MICRO"; any other name cleaned ("Black-micro" → "BLACK MICRO"). */
export const fabricKey = (s: string | null | undefined): string => {
  const c = clean(s);
  return SYNONYMS.find(g => g.includes(c))?.[0] ?? c;
};
