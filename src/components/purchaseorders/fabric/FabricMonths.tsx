// Month by month: meters received each month, stacked by the three fabrics
// bought most over the two years (each keeps its colour whatever period is
// picked), the rest as "Other fabrics" in grey. A tap on a month lists its
// whole split under the chart; "Table" shows the same as rows.
import { useState } from 'react';
import { T, S } from '../../../lib/theme';
import { TileLabel, TileHint, tileCard } from '../../ui/StatTile';
import StackCols, { Swatch, type Col } from './StackCols';
import { meters, monthLabel, pct } from './fabricFormat';
import type { Analysis } from './fabricModel';

const OTHER = '_other';

export default function FabricMonths({ a, palette, labelOf }: { a: Analysis; palette: Map<string, string>; labelOf: (fam: string) => string }) {
  const months = a.months.slice(-12);
  const oneYear = months[0].slice(0, 4) === months[months.length - 1].slice(0, 4);
  const [sel, setSel] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const pick = sel && months.includes(sel) ? sel : months[months.length - 1];
  const fams = [...palette.keys()];
  const color = (k: string) => palette.get(k) ?? T.vzOther;
  const cols: Col[] = months.map(m => {
    const mm = a.byMonth.get(m) ?? new Map<string, number>();
    const other = [...mm].filter(([k]) => !palette.has(k)).reduce((t, [, v]) => t + v, 0);
    return { key: m, label: monthLabel(m, oneYear), parts: [...fams.map(k => ({ key: k, label: labelOf(k), value: mm.get(k) ?? 0, color: color(k) })), { key: OTHER, label: 'Other fabrics', value: other, color: T.vzOther }] };
  });
  const totalOf = (k: string) => (k === OTHER ? a.meters - fams.reduce((t, f) => t + (a.fabrics.find(x => x.key === f)?.meters ?? 0), 0) : a.fabrics.find(x => x.key === k)?.meters ?? 0);
  const ranked = (m: string) => [...(a.byMonth.get(m) ?? new Map<string, number>())].sort((x, y) => y[1] - x[1]);
  const sum = (m: string) => ranked(m).reduce((t, [, v]) => t + v, 0);
  const rows = ranked(pick), rest = rows.slice(5), restM = rest.reduce((t, [, v]) => t + v, 0);
  const cell: React.CSSProperties = { ...S.tdStyle, padding: '8px 10px', fontSize: 12, whiteSpace: 'nowrap' };
  return (
    <div style={tileCard}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div><TileLabel>Month by month</TileLabel><TileHint gap={8}>Meters received each month. Tap a month for its split</TileHint></div>
        <button type="button" className="touch44" onClick={() => setTable(v => !v)} aria-pressed={table} style={{ ...S.btnGhost, ...S.btnSm, fontSize: 11 }}>{table ? 'Chart' : 'Table'}</button>
      </div>
      {table ? (
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Month', 'All fabric', 'Most used', 'Next'].map(h => <th key={h} style={{ ...S.thStyle, padding: '6px 10px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
            <tbody>
              {[...months].reverse().map(m => {
                const r = ranked(m), s = sum(m);
                return (
                  <tr key={m} style={{ borderTop: `1px solid ${T.bd}` }}>
                    <td style={cell}>{monthLabel(m)}</td>
                    <td style={{ ...cell, fontFamily: T.mono }}>{meters(s)}</td>
                    <td style={cell}>{r[0] ? `${labelOf(r[0][0])} · ${pct(r[0][1], s)}%` : '—'}</td>
                    <td style={cell}>{r[1] ? `${labelOf(r[1][0])} · ${meters(r[1][1])}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (<>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginBottom: 10 }}>
          {[...fams, OTHER].map(k => (
            <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: T.tx2 }}>
              <Swatch color={color(k)} />{k === OTHER ? 'Other fabrics' : labelOf(k)}<span style={{ fontFamily: T.mono, color: T.tx3 }}>{meters(totalOf(k))}</span>
            </span>
          ))}
        </div>
        <StackCols cols={cols} selected={pick} onSelect={setSel} />
        <div aria-live="polite" style={{ marginTop: 12, borderTop: `1px solid ${T.bd}`, paddingTop: 10 }}>
          <div style={{ fontSize: 12, color: T.tx, fontWeight: 600 }}>{monthLabel(pick)} · <span style={{ fontFamily: T.mono }}>{meters(sum(pick))}</span></div>
          {rows.slice(0, 5).map(([k, v]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.tx2, marginTop: 6 }}>
              <Swatch color={color(k)} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{labelOf(k)}</span>
              <span style={{ fontFamily: T.mono, color: T.tx }}>{meters(v)}</span><span style={{ fontFamily: T.mono, color: T.tx3, width: 38, textAlign: 'right' }}>{pct(v, sum(pick))}%</span>
            </div>
          ))}
          {rest.length > 0 && <div style={{ fontSize: 11, color: T.tx3, marginTop: 6 }}>+ {rest.length} more fabric{rest.length === 1 ? '' : 's'} · {meters(restM)}</div>}
          {!rows.length && <div style={{ fontSize: 11, color: T.tx3, marginTop: 6 }}>No fabric received this month.</div>}
        </div>
      </>)}
    </div>
  );
}
