// Jobwork lines on the sheet against what job work orders really paid
// (owner, 27 Dec 2026). A line labelled Jobwork ("HANDWORK", "EMBROIDERY")
// is matched to job work of that type — its name is the type, or starts with
// it — same unit only, this SKU's job first, any SKU's otherwise.
import { money } from '../costing/costingModel';
import { unitOf } from '../../purchaseorders/poStats';
import { norm } from './normName';
import type { JobLine } from './jobLines';
import type { Evidence, SheetLine } from './evidence';

const r2 = (x: number) => Math.round(x * 100) / 100;
const DATE_IN = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
const day = (d: string | null) => (d ? DATE_IN.format(new Date(d + 'T00:00:00')) : 'undated');

export function jobEvidence(lines: SheetLine[], jobs: JobLine[], skuN: string): Omit<Evidence, 'id'>[] {
  const out: Omit<Evidence, 'id'>[] = [];
  for (const l of lines) {
    if (l.kind !== 'jobwork' || !(l.rate > 0) || !l.nameN) continue;
    const named = jobs.filter(j => { const t = norm(j.type); return !!t && (l.nameN === t || l.nameN.startsWith(t)); });
    const rated = named.filter(j => unitOf(j.unit) === unitOf(l.unit));
    if (!rated.length) continue;
    const same = rated.filter(j => skuN && norm(j.sku) === skuN);
    const use = (same.length ? same : rated)[0];
    const diff = r2((l.rate - use.rate) * l.qty);
    const where = same.length ? '' : `, for ${use.sku || 'another SKU'}`;
    out.push({
      kind: 'jw_rate_vs_sheet', title: `${l.name}: sheet ${money(l.rate)} vs job work ${money(use.rate)}`,
      detail: `JW #${use.jw} (${use.vendor || 'jobworker'}, ${day(use.date)}${where}) is ${money(use.rate)} per ${use.unit || l.unit} for ${use.type}; the sheet costs it at ${money(l.rate)} per ${l.unit} from ${l.supplier}. At ${l.qty} ${l.unit} per piece the sheet is ${diff >= 0 ? `${money(diff)} higher` : `${money(-diff)} lower`} than this job.`,
      impactPerPc: diff > 0 ? diff : null, pos: [],
      action: Math.abs(l.rate - use.rate) >= 0.005 ? { type: 'use_rate', ci: l.ci, si: l.si, rate: use.rate, label: `Use ${money(use.rate)} as rate` } : undefined,
    });
  }
  return out;
}
