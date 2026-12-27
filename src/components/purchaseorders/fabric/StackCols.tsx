// Columns, one per month, each stacked by series (one series is a plain
// column). Thin marks: at most 24px wide, a 2px surface gap between the
// parts, a 4px rounded top and a square base. The month's total sits on the
// cap; a tap picks the month (the readout under the chart lists every part,
// so no value hides behind a hover). Each column is a button at least 44px
// wide: many months scroll sideways on a phone rather than shrink.
import { T, alpha } from '../../../lib/theme';
import { compact, meters } from './fabricFormat';

export interface ColPart { key: string; label: string; value: number; color: string }
export interface Col { key: string; label: string; parts: ColPart[] }

export default function StackCols({ cols, selected, onSelect, height = 132 }: {
  cols: Col[]; selected: string | null; onSelect: (key: string) => void; height?: number;
}) {
  const totals = cols.map(c => c.parts.reduce((t, p) => t + p.value, 0));
  const max = Math.max(1, ...totals);
  return (
    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols.length}, minmax(44px, 1fr))`, gap: 2, alignItems: 'end', minWidth: 0 }}>
        {cols.map((c, i) => {
          const on = selected === c.key, shown = c.parts.filter(p => p.value > 0);
          return (
            <button key={c.key} type="button" aria-pressed={on} onClick={() => onSelect(c.key)}
              aria-label={`${c.label}: ${meters(totals[i])}${shown.length > 1 ? `. ${shown.map(p => `${p.label} ${meters(p.value)}`).join(', ')}` : ''}`}
              style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '6px 0 4px', border: 'none', borderRadius: 8,
                background: on ? alpha(T.ac2, 0.1) : 'transparent', cursor: 'pointer', fontFamily: T.sans }}>
              <span style={{ fontFamily: T.mono, fontSize: 10, fontWeight: on ? 700 : 500, color: on ? T.tx : T.tx2, marginBottom: 4, whiteSpace: 'nowrap' }}>{compact(totals[i])}</span>
              <span aria-hidden style={{ height, width: '100%', display: 'flex', flexDirection: 'column-reverse', alignItems: 'center', gap: 2 }}>
                {shown.map((p, j) => (
                  <span key={p.key} title={`${c.label} · ${p.label}: ${meters(p.value)}`}
                    style={{ flexShrink: 0, width: 'min(100%, 24px)', height: Math.max(2, (p.value / max) * height - 2), background: p.color,
                      borderRadius: j === shown.length - 1 ? '4px 4px 0 0' : 0 }} />
                ))}
              </span>
              <span style={{ fontSize: 10, color: on ? T.tx : T.tx3, marginTop: 6, whiteSpace: 'nowrap' }}>{c.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A swatch and a name: the legend entry and the readout's key. */
export const Swatch = ({ color }: { color: string }) => (
  <span aria-hidden style={{ width: 9, height: 9, borderRadius: 2, background: color, flexShrink: 0, display: 'inline-block' }} />
);
