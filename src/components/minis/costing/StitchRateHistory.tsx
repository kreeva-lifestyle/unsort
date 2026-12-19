// Under a component's stitch rate on the costing sheet (owner, 19 Dec 2026 —
// the screen the owner approved as "screenshot 2"): the rate over time as one
// line, each change a dot with its rate above and its date below, then every
// change in words, newest first: old → new, the date and time, and who saved it.
// One series, so no legend; each dot carries its own rate and date.
import { T } from '../../../lib/theme';
import { money } from './costingModel';
import type { StitchChange } from './stitchHistory';

// X1 leaves room for half of the last date label ("Now · 28 Dec") inside the frame.
const W = 340, H = 118, X0 = 30, X1 = W - 42, Y0 = 30, Y1 = 74, MAX_DOTS = 8;
const day = (s: string) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const when = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
const label: React.CSSProperties = { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: T.tx3 };
const rateOf = (v: number | null) => (v == null ? null : Number(v));

/** What one change says, in words. */
function what(c: StitchChange) {
  const from = rateOf(c.old_rate), to = rateOf(c.new_rate);
  if (c.is_start && to != null) return <>{money(to)} <span style={{ fontFamily: T.sans, fontSize: 11, color: T.tx3 }}>· rate when the history began</span></>;
  if (from == null && to != null) return <>Set at {money(to)}</>;
  if (to == null) return <>{from == null ? '—' : money(from)} <span style={{ color: T.tx3 }}>→</span> cleared</>;
  return <>{money(from as number)} <span style={{ color: T.tx3 }}>→</span> {money(to)}</>;
}

export default function StitchRateHistory({ changes, failed }: { changes: StitchChange[] | undefined; failed: boolean }) {
  if (failed) return <div style={{ fontSize: 11, color: T.tx3, marginBottom: 10 }}>The stitch rate history could not be loaded.</div>;
  if (!changes?.length) return null;
  const dots = changes.filter(c => c.new_rate != null).slice(-MAX_DOTS);
  const latest = changes[changes.length - 1];
  const vals = dots.map(d => Number(d.new_rate)), lo = Math.min(...vals), hi = Math.max(...vals);
  const x = (i: number) => (dots.length === 1 ? W / 2 : X0 + (i * (X1 - X0)) / (dots.length - 1));
  const y = (v: number) => (hi === lo ? (Y0 + Y1) / 2 : Y1 - ((v - lo) / (hi - lo)) * (Y1 - Y0));
  const real = changes.filter(c => !c.is_start).length;
  const said = dots.map(d => `${money(Number(d.new_rate))} on ${day(d.created_at)}`).join('; ');
  return (
    <div style={{ border: `1px solid ${T.bd}`, borderRadius: T.rXl, background: 'rgba(255,255,255,0.02)', padding: '14px 14px 12px', marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span style={label}>Stitch rate history</span>
        <span style={{ fontSize: 11, color: T.tx3 }}>{real ? `${real} change${real === 1 ? '' : 's'}` : `since ${day(changes[0].created_at)}`}</span>
      </div>
      {dots.length > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stitch rate: ${said}`} style={{ display: 'block', width: '100%', maxWidth: 420, height: 'auto', marginTop: 4 }}>
          <line x1={X0 - 14} x2={X1 + 14} y1={Y1 + 14} y2={Y1 + 14} stroke={T.bd2} strokeWidth={1} />
          {dots.length > 1 && <polyline points={dots.map((d, i) => `${x(i)},${y(Number(d.new_rate))}`).join(' ')} fill="none" stroke={T.yl} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {dots.map((d, i) => {
            const v = Number(d.new_rate), now = d === latest;
            return (
              <g key={`${d.created_at}-${i}`}>
                <title>{`${when(d.created_at)} · ${money(v)}${d.changed_by_name ? ` · ${d.changed_by_name}` : ''}`}</title>
                <circle cx={x(i)} cy={y(v)} r={now ? 5.5 : 4} fill={T.yl} stroke={T.s} strokeWidth={2} />
                <text x={x(i)} y={y(v) - 10} textAnchor="middle" fontFamily={T.mono} fontSize={11} fontWeight={now ? 700 : 500} fill={T.tx}>{money(v)}</text>
                <text x={x(i)} y={H - 8} textAnchor="middle" fontFamily={T.sans} fontSize={10} fill={now ? T.tx2 : T.tx3}>{now ? `Now · ${day(d.created_at)}` : day(d.created_at)}</text>
              </g>
            );
          })}
        </svg>
      )}
      <div style={{ ...label, fontSize: 10, margin: '10px 0 4px' }}>Every change</div>
      {[...changes].reverse().map((c, i) => {
        const from = rateOf(c.old_rate), to = rateOf(c.new_rate);
        const d = from != null && to != null ? Math.round((to - from) * 1000) / 1000 : null;
        return (
          <div key={`${c.created_at}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: `1px solid ${T.bd}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: T.mono, fontSize: 13, color: T.tx }}>{what(c)}</div>
              <div style={{ fontSize: 11, color: T.tx3, marginTop: 3 }}>{when(c.created_at)}{c.changed_by_name ? ` · ${c.changed_by_name}` : ''}</div>
            </div>
            {d != null && d !== 0 && <span style={{ fontFamily: T.mono, fontSize: 12, fontWeight: 600, color: T.tx2, whiteSpace: 'nowrap' }}>{d > 0 ? '▲ +' : '▼ −'}{money(Math.abs(d))}</span>}
          </div>
        );
      })}
    </div>
  );
}
