// Material balance for one job, one block per material: the headline is what
// the jobworker should still hold; under it sent · returned · used. A
// material listed as several rows (a row per TP) shows them as one sum each —
// "Given · 17 TPs: 83 · 101 · … = 1592.5 m", and "To give" for the rows that
// have not gone yet — so the total closes the list (owner, 4 Dec 2026: "show
// total of units at the end"). A negative hold on a costing row means more
// was used than planned — shown in red as "over". With more than one
// material the totals close the card.
import { T } from '../../lib/theme';
import { qty, n, unitShort, totalByUnit, groupBalances, rowsWord, type MaterialBalance } from './jobworkModel';

/** `per`: the job's unit for usage ("pc" or "m"). */
export default function JobBalance({ rows, per = 'pc' }: { rows: MaterialBalance[]; per?: string }) {
  if (!rows.length) return <div style={{ fontSize: 11, color: T.tx3, padding: '6px 0' }}>No material listed on this job — edit it to add what you give the jobworker.</div>;
  const stat = (label: string, v: string, tone: string = T.tx2) => <span style={{ whiteSpace: 'nowrap' }}>{label} <b style={{ fontFamily: T.mono, fontWeight: 600, color: tone }}>{v}</b></span>;
  // Still to give on a row: what it lists − what went.
  const due = (b: MaterialBalance) => (b.m.removed || b.m.qty == null ? 0 : Math.max(0, n(b.m.qty) - b.sent));
  const sum = (f: (b: MaterialBalance) => number) => totalByUnit(rows.map(b => ({ unit: b.m.unit, qty: f(b) })));
  const soft: React.CSSProperties = { fontWeight: 400, color: T.tx3, fontSize: 11 };
  // "Given · 17 TPs: 83 · 101 · … = 1592.5 m"
  const tally = (label: string, tone: string, list: number[], unit: string) => list.length > 0 && (
    <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.7, marginTop: 4 }}>
      <b style={{ color: tone, fontWeight: 600 }}>{label}</b> · {rowsWord(list.length, unit)}:{' '}
      <span style={{ fontFamily: T.mono, color: T.tx2 }}>{list.map(qty).join(' · ')}</span>{' = '}
      <b style={{ fontFamily: T.mono, color: T.tx, whiteSpace: 'nowrap' }}>{qty(list.reduce((a, v) => a + v, 0))} {unitShort(unit)}</b>
    </div>
  );
  const groups = groupBalances(rows);
  return (
    <div>
      {groups.map((g, i) => {
        const u = unitShort(g.unit), one = g.rows === 1 ? g.items[0] : null;
        const over = g.used != null && g.held < -1e-9;
        const dues = g.items.map(due).filter(v => v > 1e-9);
        return (
          <div key={g.key} style={{ padding: '10px 0', borderTop: i ? `1px solid ${T.bd}` : 'none' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: one?.m.removed ? T.tx3 : T.tx, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {g.name}{one?.m.qty != null && <span style={soft}> · {qty(one.m.qty)} {u}</span>}
                {g.per_piece != null && <span style={soft}> · {qty(g.per_piece)} {u}/{per}</span>}
              </span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: T.tx3, whiteSpace: 'nowrap' }}>
                {over ? 'used over plan' : 'with them'}{' '}
                <b style={{ fontFamily: T.mono, fontSize: 14, color: over ? T.re : g.held > 1e-9 ? T.yl : T.gr }}>{qty(Math.abs(g.held))} {u}</b>
              </span>
            </div>
            {!one && tally('Given', T.gr, g.items.map(b => b.sent).filter(v => v > 1e-9), g.unit)}
            {!one && tally('To give', T.yl, dues, g.unit)}
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11, color: T.tx3, marginTop: 4 }}>
              {one && dues.length > 0 && stat('To give', `${qty(dues[0])} ${u}`, T.yl)}
              {stat('Sent', `${qty(g.sent)} ${u}`)}{stat('Returned', `${qty(g.returned)} ${u}`)}
              {stat('Used', g.used == null ? '—' : `${qty(g.used)} ${u}`)}
            </div>
          </div>
        );
      })}
      {groups.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px 14px', flexWrap: 'wrap', fontSize: 11, color: T.tx3, padding: '10px 0 2px', borderTop: `1px solid ${T.bd2}` }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: T.tx }}>Total</span>
          {sum(due) && stat('To give', sum(due), T.yl)}{stat('Sent', sum(b => b.sent) || '0')}{stat('Returned', sum(b => b.returned) || '0')}
          <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>with them <b style={{ fontFamily: T.mono, fontSize: 14, color: T.tx }}>{sum(b => Math.max(0, b.held)) || '0'}</b></span>
        </div>
      )}
      {groups.some(g => g.used == null) && <div style={{ fontSize: 10, color: T.tx3, marginTop: 6 }}>"—" = no quantity or usage listed for the row, so "with them" includes what was already used.</div>}
    </div>
  );
}
