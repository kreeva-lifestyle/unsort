// "What to act on" — the analysis read the way a buyer reads it (owner,
// 27 Dec 2026: "Think like a businessman and an analyst … for cost reduction
// and pricing pressure"). Plain rules over the numbers, no AI, every figure
// traceable to the order lines:
//   save     — volume to bargain with (each ₹1/m off, per month and year);
//              the same fabric bought dearer from one supplier than another;
//   rise     — a supplier's rate for a fabric going up;
//   risk     — one fabric from one supplier; one supplier holding most of it;
//   supplier — delivered short or over what was ordered; slow deliveries;
//   focus    — the few fabrics that make most of the bill;
//   data     — what keeps the numbers from being complete.
import type { Analysis, FabricStat, Tally } from './fabricModel';
import { inr, meters, pct, rate, day, plural } from './fabricFormat';

export type Tone = 'save' | 'rise' | 'risk' | 'supplier' | 'focus' | 'data';
export interface Insight { id: string; tone: Tone; title: string; detail: string; action?: string; perMonth?: number; fabric?: string; supplier?: string }

const wavg = (t: Tally) => (t.rated > 0 ? t.spend / t.rated : null);
const top = (m: Map<string, { meters: number }>) => [...m].sort((a, b) => b[1].meters - a[1].meters)[0];

export function insightsOf(a: Analysis, name: (supplierKey: string) => string): Insight[] {
  const n = a.months.length, out: Insight[] = [];
  const perMo = (v: number) => v / n;
  // Volume to bargain with: the three biggest fabrics that carry a rate.
  for (const f of a.fabrics.slice(0, 3)) {
    const r = wavg(f), [sk, st] = top(f.suppliers), share = pct(st.meters, f.meters), cov = pct(f.rated, f.meters);
    if (r === null) continue;
    out.push({ id: `lever:${f.key}`, tone: 'save', fabric: f.key, supplier: sk, perMonth: perMo(f.meters),
      title: `${f.label}: each ₹1/m off saves ${inr(perMo(f.meters))} a month`,
      detail: `You bought ${meters(f.meters)} in ${plural(n, 'month')} (${meters(perMo(f.meters))} a month)${share >= 50 ? `, ${share}% of it from ${name(sk)}` : ''}, at ${rate(r)} on average${cov < 80 ? ` (on the ${cov}% of its meters that carry a rate)` : ''}. That is ${inr(perMo(f.meters) * 12)} a year for every ₹1/m.`,
      action: `Use this volume to ask ${share >= 50 ? name(sk) : 'your suppliers'} for a lower rate.` });
  }
  for (const f of a.fabrics) {
    const rated = [...f.suppliers].filter(([, t]) => t.rated > 0).map(([k, t]) => ({ k, t, r: wavg(t)! })).sort((x, y) => x.r - y.r);
    // The same fabric bought dearer from one supplier than from another.
    if (rated.length >= 2) {
      const low = rated[0];
      for (const hi of rated.slice(1)) {
        if (hi.r < low.r * 1.02) continue;
        const saving = hi.t.rated * (hi.r - low.r);
        out.push({ id: `cheaper:${f.key}:${hi.k}`, tone: 'save', fabric: f.key, supplier: hi.k, perMonth: perMo(saving),
          title: `${f.label}: ${name(hi.k)} charges ${pct(hi.r - low.r, low.r)}% more than ${name(low.k)}`,
          detail: `${name(hi.k)} ${rate(hi.r)} against ${name(low.k)} ${rate(low.r)} on average. ${name(hi.k)}'s ${meters(hi.t.rated)} at the lower rate would have cost ${inr(saving)} less (${inr(perMo(saving))} a month). Check the two are the same quality first.`,
          action: `Show ${name(hi.k)} the ${rate(low.r)} rate, or give the next order to ${name(low.k)}.` });
      }
    }
    out.push(...rises(f, n, name));
    // One fabric, one supplier: nothing to bargain with and no fallback.
    if (f.suppliers.size === 1 && pct(f.meters, a.meters) >= 5) {
      const [sk] = top(f.suppliers);
      out.push({ id: `single:${f.key}`, tone: 'risk', fabric: f.key, supplier: sk, title: `${f.label} comes only from ${name(sk)}`,
        detail: `${meters(f.meters)} (${pct(f.meters, a.meters)}% of all fabric) from one supplier. Without a second quote there is nothing to bargain with, and no fallback if they run late.`,
        action: `Get a rate for ${f.label} from one more supplier.` });
    }
  }
  for (const s of a.suppliers) {
    if (pct(s.meters, a.meters) >= 35) out.push({ id: `big:${s.key}`, tone: 'risk', supplier: s.key, title: `${s.name} supplies ${pct(s.meters, a.meters)}% of all your fabric`,
      detail: `${meters(s.meters)} in ${plural(n, 'month')}, across ${plural(s.fabrics.size, 'fabric')}. You are a big customer for them.`,
      action: 'Ask for a volume rate or longer credit, and keep a second supplier quoting.' });
    const gap = s.received - s.ordered;
    if (s.ordered >= 200 && Math.abs(gap) / s.ordered > 0.03) out.push({ id: `fill:${s.key}`, tone: 'supplier', supplier: s.key,
      title: gap < 0 ? `${s.name} delivered ${pct(s.received, s.ordered)}% of what was ordered` : `${s.name} sent ${pct(gap, s.ordered)}% more than ordered`,
      detail: gap < 0 ? `${meters(-gap)} short on finished orders.` : `${meters(gap)} more than ordered on finished orders: fabric paid for without being ordered.`,
      action: gap < 0 ? 'Check the short meters were not billed.' : 'Ask them to send only what is ordered, or to take the extra back.' });
  }
  const leads = a.suppliers.filter(s => s.leadDays !== null && s.leadOrders >= 2);
  const mid = leads.map(s => s.leadDays!).sort((x, y) => x - y)[Math.floor(leads.length / 2)];
  for (const s of leads) if (leads.length >= 3 && s.leadDays! >= 7 && s.leadDays! >= mid * 1.5) out.push({ id: `lead:${s.key}`, tone: 'supplier', supplier: s.key,
    title: `${s.name} takes ${s.leadDays} days to deliver`, detail: `From the order to its first delivery, over ${plural(s.leadOrders, 'order')}. Most suppliers take about ${mid} days.`,
    action: 'Order earlier from them, or put an expected date on the PO.' });
  let run = 0, k = 0;
  while (k < a.fabrics.length && run < a.meters * 0.6 && k < 3) run += a.fabrics[k++].meters;
  if (a.fabrics.length > k && pct(run, a.meters) >= 50) out.push({ id: 'focus', tone: 'focus',
    title: `${a.fabrics.slice(0, k).map(f => f.label).join(', ')}: ${pct(run, a.meters)}% of all fabric`,
    detail: `The other ${plural(a.fabrics.length - k, 'fabric')} together are ${100 - pct(run, a.meters)}%. Rate talks on ${k === 1 ? 'this one' : `these ${k}`} move the bill the most.` });
  out.push(...dataGaps(a));
  const rank: Tone[] = ['save', 'rise', 'risk', 'supplier', 'focus', 'data'];
  return out.sort((x, y) => rank.indexOf(x.tone) - rank.indexOf(y.tone) || (y.perMonth ?? 0) - (x.perMonth ?? 0));
}

/** A supplier's rate for a fabric, first order against the latest, when it went up 2% or more. */
function rises(f: FabricStat, n: number, name: (k: string) => string): Insight[] {
  const bySup = new Map<string, typeof f.points>();
  for (const p of f.points) bySup.set(p.supplier, [...(bySup.get(p.supplier) ?? []), p]);
  return [...bySup].flatMap(([sk, ps]) => {
    const a = ps[0], b = ps[ps.length - 1];
    if (ps.length < 2 || a.date === b.date || b.rate < a.rate * 1.02) return [];
    const extra = (b.rate - a.rate) * ((f.suppliers.get(sk)?.meters ?? 0) / n);
    return [{ id: `rise:${f.key}:${sk}`, tone: 'rise' as const, fabric: f.key, supplier: sk, perMonth: extra,
      title: `${f.label} from ${name(sk)} is up ${pct(b.rate - a.rate, a.rate)}%`,
      detail: `${rate(a.rate)} on ${day(a.date)} (PO #${a.po}) → ${rate(b.rate)} on ${day(b.date)} (PO #${b.po}). At your volume that is ${inr(extra)} more a month.`,
      action: `Ask ${name(sk)} why, and check the selling price of the designs that use ${f.label}.` }];
  });
}

function dataGaps(a: Analysis): Insight[] {
  const out: Insight[] = [];
  if (a.rated < a.meters * 0.8) {
    const unrated = a.fabrics.filter(f => f.meters - f.rated > 0).slice(0, 3).map(f => `${f.label} ${pct(f.meters - f.rated, f.meters)}%`);
    out.push({ id: 'rates', tone: 'data', title: `Only ${pct(a.rated, a.meters)}% of the fabric has a rate on its order`,
      detail: `${a.ratedLines} of ${plural(a.lines, 'order line')} carry a rate, so the rupee figures cover ${pct(a.rated, a.meters)}% of the meters. Unrated: ${unrated.join(', ')}.`,
      action: 'Type the rate on every fabric line when raising the PO.' });
  }
  if (a.noPart >= a.meters * 0.2) out.push({ id: 'parts', tone: 'data', title: `${pct(a.noPart, a.meters)}% of the fabric doesn't say what it was for`,
    detail: 'Fill "For" (Lehenga, Blouse, Dupatta…) on PO lines to see which part uses the most fabric.' });
  const nd = a.nonDesign.reduce((t, x) => t + x.meters, 0);
  if (nd > 0) out.push({ id: 'skus', tone: 'data', title: `${meters(nd)} bought under text that isn't a design code`,
    detail: `${a.nonDesign.slice(0, 4).map(x => a.skuLabel.get(x.sku) ?? x.sku).join(', ')}${a.nonDesign.length > 4 ? ` and ${a.nonDesign.length - 4} more` : ''}.`,
    action: "Pick the design's SKU on the PO line, so fabric adds up per design." });
  for (const c of a.codes) out.push({ id: `code:${c.name}`, tone: 'data', title: `"${c.name}" was typed as a fabric name`,
    detail: `${meters(c.meters)}: probably a shade code in the name box. It is kept as its own fabric here.` });
  if (a.handTypedPos > 0) out.push({ id: 'typed', tone: 'data', title: `${plural(a.handTypedPos, 'order')} name the supplier by hand`,
    detail: 'Not picked from Contacts, so they may not add up with the same supplier\'s other orders.' });
  return out;
}
