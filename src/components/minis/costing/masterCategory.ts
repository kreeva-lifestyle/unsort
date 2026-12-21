// The master sheet's CATEGORY on a costing sheet (owner, 21 Dec 2026: "dont
// allow to change if it matches with master sheet"). The sheet writes it in
// capitals (LEHENGA CHOLI, CO-ORDS); Settings → Categories spells it its own
// way (Lehenga Choli, Co-Ords, Salwar Kameez/Dresses). A Settings category
// matches when it reads the same with case, spaces and marks ignored, or when
// one of its "/" parts does (Salwar Kameez/Dresses takes SALWAR KAMEEZ). A
// match fills the category and locks it, as the master price locks the
// selling price; a sheet category that matches none (KURTI, TOP…) leaves the
// box open. Pure — no React, no Supabase.
const key = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function matchMasterCategory(master: string | null | undefined, categories: string[]): string | null {
  const m = key(master || '');
  if (!m) return null;
  return categories.find(c => key(c) === m)
    ?? categories.find(c => c.split('/').some(part => key(part) === m))
    ?? null;
}
