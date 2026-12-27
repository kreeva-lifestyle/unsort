// Rate over time for one fabric: every order line that carries a rate is a
// dot at its order date and ₹/m, joined per supplier in date order. A
// supplier's colour is the same as in the supplier split above it; the dots
// carry a surface ring so crossing lines stay readable. Every value is also
// in the list under the chart (newest first), so nothing needs a hover.
import { T } from '../../../lib/theme';
import { Swatch } from './StackCols';
import { rate, day, meters } from './fabricFormat';
import type { RatePoint } from './fabricModel';

const W = 340, H = 168, L = 44, R = 14, TOP = 12, B = 24;
const at = (d: string) => Date.parse(d + 'T00:00:00');

export default function RateChart({ points, colorOf, nameOf }: { points: RatePoint[]; colorOf: (s: string) => string; nameOf: (s: string) => string }) {
  if (!points.length) return <div style={{ fontSize: 11, color: T.tx3 }}>No order line of this fabric carries a rate yet. Type the rate when raising the PO and it shows here.</div>;
  const ts = points.map(p => at(p.date)), t0 = Math.min(...ts), t1 = Math.max(...ts);
  let lo = Math.min(...points.map(p => p.rate)), hi = Math.max(...points.map(p => p.rate));
  if (hi === lo) { lo *= 0.9; hi = hi * 1.1 || 1; } else { const pad = (hi - lo) * 0.2; lo -= pad; hi += pad; }
  lo = Math.max(0, lo);
  const x = (t: number) => (t1 === t0 ? (L + W - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - B);
  const bySup = new Map<string, RatePoint[]>();
  for (const p of points) bySup.set(p.supplier, [...(bySup.get(p.supplier) ?? []), p]);
  const tick = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: v < 100 ? 1 : 0 })}`;
  const newest = [...points].reverse();
  return (
    <div>
      {bySup.size > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginBottom: 6 }}>
          {[...bySup.keys()].map(s => <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: T.tx2 }}><Swatch color={colorOf(s)} />{nameOf(s)}</span>)}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" style={{ width: '100%', maxWidth: 600, height: 'auto', display: 'block' }}
        aria-label={`Rate per meter over time: ${newest.slice(0, 6).map(p => `${rate(p.rate)} on ${day(p.date)} from ${nameOf(p.supplier)}`).join('; ')}`}>
        {[lo, (lo + hi) / 2, hi].map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={T.bd2} strokeWidth={1} />
            <text x={L - 6} y={y(v) + 3} textAnchor="end" fontFamily={T.mono} fontSize={10} fill={T.tx3}>{tick(v)}</text>
          </g>
        ))}
        <text x={x(t0)} y={H - 6} textAnchor={t1 === t0 ? 'middle' : 'start'} fontFamily={T.sans} fontSize={10} fill={T.tx3}>{day(points[0].date)}</text>
        {t1 !== t0 && <text x={x(t1)} y={H - 6} textAnchor="end" fontFamily={T.sans} fontSize={10} fill={T.tx3}>{day(points[points.length - 1].date)}</text>}
        {[...bySup].map(([s, ps]) => ps.length > 1 && (
          <polyline key={s} points={ps.map(p => `${x(at(p.date))},${y(p.rate)}`).join(' ')} fill="none" stroke={colorOf(s)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {points.map(p => (
          <g key={p.itemId}>
            <title>{`PO #${p.po} · ${day(p.date)} · ${nameOf(p.supplier)} · ${rate(p.rate)} · ${meters(p.qty)}`}</title>
            <circle cx={x(at(p.date))} cy={y(p.rate)} r={12} fill="transparent" />
            <circle cx={x(at(p.date))} cy={y(p.rate)} r={4.5} fill={colorOf(p.supplier)} stroke={T.bg} strokeWidth={2} />
          </g>
        ))}
      </svg>
      <div style={{ marginTop: 8 }}>
        {newest.slice(0, 8).map(p => (
          <div key={p.itemId} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.tx2, padding: '5px 0', borderTop: `1px solid ${T.bd}` }}>
            <Swatch color={colorOf(p.supplier)} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{day(p.date)} · PO #{p.po} · {nameOf(p.supplier)}</span>
            <span style={{ fontFamily: T.mono, color: T.tx3 }}>{meters(p.qty)}</span>
            <span style={{ fontFamily: T.mono, color: T.tx, fontWeight: 600 }}>{rate(p.rate)}</span>
          </div>
        ))}
        {newest.length > 8 && <div style={{ fontSize: 11, color: T.tx3, paddingTop: 5 }}>+ {newest.length - 8} older rates</div>}
      </div>
    </div>
  );
}
