// What each costing line is — Fabric, Material or Jobwork (owner, 27 Dec
// 2026: "once the product is saved, auto detect whether it's a jobwork,
// material, fabric; AI predicts and labels it; the user can change it").
// On every save, a line the owner has not labelled gets its label from, in
// order: the owner's own label for that name on any sheet (so a correction
// teaches every sheet), the word MATERIAL, labour words, the job work types,
// how that item was bought on purchase orders, trim words, the supplier
// (a jobworker, or what it is usually ordered for), and a metre/yard unit.
// Names none of these place go to the costing-kinds AI. Best effort: a failed
// look-up never stops a save — the line stays unlabelled until the next one.
import { supabase } from '../../../lib/supabase';
import { logSwallowed } from '../../../lib/errorLogger';
import { selectedSupplier, type CostingComponent, type CostingSub, type SubKind } from './costingModel';
import { loadInhouse } from './inhouse';

export const KIND_LABEL: Record<SubKind, string> = { fabric: 'Fabric', material: 'Material', jobwork: 'Jobwork' };
export const KINDS: SubKind[] = ['fabric', 'material', 'jobwork'];
const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');
const JOB_WORDS = /STITCH|CUTTING|\bCUT\b|IRONING|\bIRON\b|WORK\b|EMBROI|PRINT|FUSING|\bDYE|WASH|PRESS|LABOU?R|TAILOR|FINISHING|CHECKING|HEMMING|SMOCK/;
const TRIM_WORDS = /LACE|LATKAN|\bZIP|THREAD|\bBAGS?\b|BUTTON|ELASTIC|CANVAS|CAN-?CAN|\bCUPS?\b|PIPING|TASSEL|\bGALA\b|HOOK|DORI|MOTI|STONE|BEAD|MIRROR|\bTAGS?\b|LABEL|\bBOX|TAPE|SEQUIN|PATCH|BROOCH|KATRI|GOTA|BORDER/;
const METRE_UNITS = new Set(['METER', 'METRE', 'MTR', 'M', 'YARD']);
const PO_KIND: Record<string, SubKind> = { fabric: 'fabric', material: 'material', job_work: 'jobwork' };

interface Evidence { learned: Map<string, SubKind>; items: Map<string, SubKind>; vendors: Map<string, SubKind>; jobTypes: Set<string>; jobworkers: Set<string>; inhouse: Set<string> }
let cache: Promise<Evidence> | null = null;
/** A save can teach a new label: the next save reads the evidence again. */
export const forgetKindEvidence = () => { cache = null; };

/** The most frequent label per name. */
const majority = (pairs: [string, SubKind][]) => {
  const count = new Map<string, Map<SubKind, number>>();
  for (const [k, v] of pairs) { if (!k) continue; const m = count.get(k) ?? new Map(); m.set(v, (m.get(v) ?? 0) + 1); count.set(k, m); }
  return new Map([...count].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]] as [string, SubKind]));
};

async function load(): Promise<Evidence> {
  const [sheets, items, jobs, inhouse] = await Promise.all([
    supabase.from('costing_products').select('components').order('updated_at', { ascending: false }).limit(1000),
    supabase.from('purchase_order_items').select('item_name, purchase_orders!inner(po_type, vendor_name, status)').neq('purchase_orders.status', 'cancelled').limit(5000),
    supabase.from('jobwork_orders').select('job_type, vendor_name').limit(5000),
    loadInhouse(),
  ]);
  for (const [what, r] of [['sheets', sheets], ['PO items', items], ['jobs', jobs]] as const) if (r.error) logSwallowed(`Costing kinds: ${what}`, r.error);
  const learned = new Map<string, SubKind>();
  for (const row of (sheets.data ?? []) as { components: CostingComponent[] }[])
    for (const c of row.components ?? []) for (const s of c.subs ?? [])
      if (s.kindBy === 'user' && s.kind && !learned.has(norm(s.name))) learned.set(norm(s.name), s.kind); // newest sheet first
  const lines = ((items.data ?? []) as unknown as { item_name: string; purchase_orders: { po_type: string; vendor_name: string } }[])
    .filter(l => PO_KIND[l.purchase_orders?.po_type]);
  const jobRows = (jobs.data ?? []) as { job_type: string | null; vendor_name: string | null }[];
  return {
    learned,
    items: majority(lines.map(l => [norm(l.item_name || ''), PO_KIND[l.purchase_orders.po_type]])),
    vendors: majority(lines.map(l => [norm(l.purchase_orders.vendor_name || ''), PO_KIND[l.purchase_orders.po_type]])),
    jobTypes: new Set(jobRows.map(j => norm(j.job_type || '')).filter(Boolean)),
    jobworkers: new Set(jobRows.map(j => norm(j.vendor_name || '')).filter(Boolean)),
    inhouse: new Set(inhouse.names.map(norm)),
  };
}

/** The rules alone: a label, or null when nothing recognises the line. */
export function detectKind(s: CostingSub, ev: Evidence): SubKind | null {
  const n = norm(s.name), sup = norm(selectedSupplier(s)?.name || '');
  if (!n) return null;
  const learned = ev.learned.get(n); if (learned) return learned;
  if (/\bMATERIALS?\b/.test(n)) return 'material';
  if (JOB_WORDS.test(n) || ev.jobTypes.has(n)) return 'jobwork';
  const bought = ev.items.get(n); if (bought) return bought;
  if (TRIM_WORDS.test(n)) return 'material';
  if (sup && !ev.inhouse.has(sup)) {
    if (ev.jobworkers.has(sup) && !ev.vendors.has(sup)) return 'jobwork';
    const usual = ev.vendors.get(sup); if (usual) return usual;
  }
  return METRE_UNITS.has(norm(s.unit)) ? 'fabric' : null;
}

async function askAi(lines: CostingSub[]): Promise<Record<string, SubKind>> {
  const seen = new Map(lines.map(s => [norm(s.name), { name: s.name.trim(), unit: s.unit, supplier: selectedSupplier(s)?.name || '' }]));
  const call = supabase.functions.invoke('costing-kinds', { body: { lines: [...seen.values()] } });
  const timeout = new Promise<null>(r => setTimeout(() => r(null), 20000)); // a dearer model or effort (Settings → Listing AI) can take longer
  const res = await Promise.race([call, timeout]);
  if (!res) { logSwallowed('Costing kinds AI', new Error('timed out')); return {}; }
  if (res.error || !res.data?.ok) { logSwallowed('Costing kinds AI', res.error ?? new Error(String(res.data?.error))); return {}; }
  return res.data.kinds as Record<string, SubKind>;
}

/** Labels every line the owner has not labelled. Never throws. */
export async function labelSubs(comps: CostingComponent[]): Promise<CostingComponent[]> {
  try {
    cache ??= load();
    const ev = await cache;
    const unknown: CostingSub[] = [];
    const ruled = comps.map(c => ({ ...c, subs: c.subs.map(s => {
      if (s.kindBy === 'user' && s.kind) return s;
      const kind = detectKind(s, ev);
      if (kind) return { ...s, kind, kindBy: 'auto' as const };
      if (s.kindBy === 'ai' && s.kind) return s; // an earlier AI label stays until the owner or the rules say otherwise
      unknown.push(s);
      return { ...s, kind: undefined, kindBy: undefined };
    }) }));
    if (!unknown.length) return ruled;
    const ai = await askAi(unknown);
    return ruled.map(c => ({ ...c, subs: c.subs.map(s => (!s.kind && ai[norm(s.name)] ? { ...s, kind: ai[norm(s.name)], kindBy: 'ai' as const } : s)) }));
  } catch (e) {
    logSwallowed('Costing kinds', e);
    cache = null;
    return comps;
  }
}

/** A line still without a label after the rules and the AI: Save asks the owner (KindAsk). */
export interface KindGap { ci: number; si: number; comp: string; sub: CostingSub }
export const kindGaps = (comps: CostingComponent[]): KindGap[] =>
  comps.flatMap((c, ci) => c.subs.flatMap((s, si) => (s.kind ? [] : [{ ci, si, comp: c.name, sub: s }])));
/** The owner's picks ("ci.si" → label) written in as their own labels. */
export const withKinds = (comps: CostingComponent[], picks: Record<string, SubKind>): CostingComponent[] =>
  comps.map((c, ci) => ({ ...c, subs: c.subs.map((s, si) => (picks[`${ci}.${si}`] ? { ...s, kind: picks[`${ci}.${si}`], kindBy: 'user' as const } : s)) }));
