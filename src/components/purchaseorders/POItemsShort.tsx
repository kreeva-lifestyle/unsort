// The items of a lump-sum PO, folded (owner, 27 Dec 2026: the phone design's
// short item list, built on "Build those 4 design touches"): one row per line —
// the name (and fabric code), quantity × rate and the line's money — with Edit
// items to open the cards again. A lump-sum order is priced as a whole, so once
// its lines are finished and scrolled past they are a list to check, not a plan
// to work out (POItemRows decides when; usePoFold). Presentation only.
import { T } from '../../lib/theme';
import { card, money } from './poFormStyle';
import type { FormItem } from './POItemRows';

const num = (s: string) => { const n = parseFloat(s); return isNaN(n) ? 0 : n; };
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });
const UNIT: Record<string, string> = { meter: 'm', piece: 'pcs', dozen: 'dozen' };
const unitWord = (u: string) => UNIT[u.trim().toLowerCase()] ?? u.trim();

export default function POItemsShort({ lines, onEdit }: { lines: FormItem[]; onEdit: () => void }) {
  return (
    <section aria-label="Items" style={{ ...card, padding: '6px 16px', gap: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 13, color: T.tx2 }}>{lines.length} {lines.length === 1 ? 'item' : 'items'} · lump sum</span>
        <button type="button" onClick={onEdit} aria-expanded={false}
          style={{ minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: T.ac2, fontFamily: T.sans, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Edit items</button>
      </div>
      {lines.map((it, i) => {
        const q = num(it.quantity), r = num(it.rate);
        return (
          <div key={it.uid ?? i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 52, borderTop: `1px solid ${T.bd}` }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {it.item_name.trim()}{it.fabric_code.trim() && <span style={{ fontFamily: T.mono, fontWeight: 400, color: T.tx2 }}> {it.fabric_code.trim()}</span>}
              </span>
              <span style={{ display: 'block', fontSize: 12, color: T.tx2, fontFamily: T.mono }}>{fmt(q)} {unitWord(it.unit)}{r > 0 ? ` × ₹${fmt(r)}` : ' · no rate yet'}</span>
            </span>
            <span style={{ fontFamily: T.mono, fontSize: 14, color: T.tx, flexShrink: 0 }}>{r > 0 ? money(Math.round(q * r * 100) / 100) : '—'}</span>
          </div>
        );
      })}
    </section>
  );
}
