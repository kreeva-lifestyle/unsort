// The last three rates of a fabric as a small graph under its line on the
// receive sheet, with the rate in the box beside them ("Now"), so a rate that
// is out of line with what the fabric cost before is seen before it is saved
// (owner, 9 Dec 2026). One series: the line and dots are the earlier orders,
// oldest on the left; every point carries its rate, date and order number, so
// nothing has to be read off an axis. A material line's earlier rates are
// its design's item, from any vendor (owner, 27 Dec 2026), and say so. With
// onUse (a line with no rate yet) the newest rate goes in the box in one tap.
import { T, S } from '../../lib/theme';
import { unitOf } from './poStats';
import type { RatePoint } from './poRateHistory';

const W = 300, H = 72, X0 = 34, X1 = W - 34, Y0 = 24, Y1 = 38;
const rupees = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const day = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const note: React.CSSProperties = { flex: '1 0 100%', fontSize: 11, color: T.tx3 };

export default function PORateTrend({ points, failed, now, unit, material = false, onUse }: {
  /** Newest first; undefined while they load. */
  points: RatePoint[] | undefined;
  failed: boolean;
  /** The rate in the box (or the order's), null when there is none yet. */
  now: number | null;
  unit: string | null | undefined;
  /** A material line: the rates are this SKU's item, from any vendor. */
  material?: boolean;
  /** The line has no rate on the order: "Use ₹…" fills its box with the newest rate. */
  onUse?: (rate: number) => void;
}) {
  if (failed) return <div style={note}>Earlier rates of this {material ? 'item' : 'fabric'} could not be loaded.</div>;
  if (!points) return null;
  if (!points.length) return <div style={note}>{material ? 'No earlier rate on record for this item of this SKU.' : 'No earlier rate on record for this fabric.'}</div>;
  const past = [...points].reverse(), last = points[0], u = unitOf(unit);
  const cols = [...past.map(p => p.rate), ...(now != null && now > 0 ? [now] : [])];
  const lo = Math.min(...cols), hi = Math.max(...cols);
  const x = (i: number) => (cols.length === 1 ? W / 2 : X0 + (i * (X1 - X0)) / (cols.length - 1));
  const y = (v: number) => (hi === lo ? (Y0 + Y1) / 2 : Y1 - ((v - lo) / (hi - lo)) * (Y1 - Y0));
  const diff = now != null && now > 0 ? Math.round((now - last.rate) * 100) / 100 : null;
  const pct = diff == null || !last.rate ? 0 : Math.abs(diff / last.rate) * 100;
  const said = `${past.map(p => `${rupees(p.rate)} on ${day(p.po_date)}, PO #${p.po_number}`).join('; ')}${now != null && now > 0 ? `; now ${rupees(now)}` : ''}`;
  return (
    <div style={{ flex: '1 0 100%', minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0 10px', fontSize: 11, color: T.tx3 }}>
        <span>Last {points.length === 1 ? 'rate' : `${points.length} rates`} · {material ? 'this SKU' : last.same_vendor ? 'this vendor' : 'other vendors'}</span>
        {onUse && (now == null || now !== last.rate) && (
          <button type="button" className="touch44" onClick={() => onUse(last.rate)} aria-label={`Use the last rate, ${rupees(last.rate)} per ${u}`}
            style={{ ...S.btnGhost, ...S.btnSm, fontSize: 11, marginLeft: 'auto' }}>Use {rupees(last.rate)}</button>
        )}
        {diff != null && <span style={{ color: pct >= 10 ? T.yl : T.tx2 }}>{diff === 0 ? 'Now the same as the last rate' : `Now ${rupees(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} the last rate (${pct.toFixed(pct < 10 ? 1 : 0)}%)`}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Earlier rates per ${u}: ${said}`} style={{ display: 'block', width: '100%', maxWidth: W, height: 'auto', marginTop: 2 }}>
        {past.length > 1 && <polyline points={past.map((p, i) => `${x(i)},${y(p.rate)}`).join(' ')} fill="none" stroke={T.ac2} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {cols.length > past.length && <line x1={x(past.length - 1)} y1={y(last.rate)} x2={x(past.length)} y2={y(cols[past.length])} stroke={T.tx3} strokeWidth={1.5} strokeDasharray="3 3" />}
        {cols.map((v, i) => {
          const p = past[i];   // undefined = the rate in the box
          return (
            <g key={i}>
              {p && <title>{`PO #${p.po_number} · ${day(p.po_date)} · ${rupees(p.rate)}/${u} · ${p.vendor_name} · ${p.item_name}${p.fabric_code ? ` · ${p.fabric_code}` : ''}`}</title>}
              <circle cx={x(i)} cy={y(v)} r={4} fill={p ? T.ac2 : T.s} stroke={p ? T.s : T.tx} strokeWidth={2} />
              <text x={x(i)} y={y(v) - 9} textAnchor="middle" fontFamily={T.mono} fontSize={11} fontWeight={p ? 500 : 700} fill={T.tx}>{rupees(v)}</text>
              <text x={x(i)} y={H - 17} textAnchor="middle" fontFamily={T.sans} fontSize={10} fill={T.tx3}>{p ? day(p.po_date) : 'Now'}</text>
              {p && <text x={x(i)} y={H - 4} textAnchor="middle" fontFamily={T.mono} fontSize={10} fill={T.tx3}>PO #{p.po_number}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
