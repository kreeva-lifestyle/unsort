// Send out (owner, 21 Dec 2026, "Lock the material"): what goes now, as the job lists it — every row still to
// go, in one go, with no number to type. A TP row says which TP it is; the total sits under the rows.
import { T, S } from '../../lib/theme';
import { qty, unitShort, totalByUnit } from './jobworkModel';

export interface GoingRow { key: string; name: string; unit: string; qty: number; tp?: number | null }

export default function SendOutList({ rows }: { rows: GoingRow[] }) {
  return (
    <div>
      <label style={S.fLabel}>Material going now</label>
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: T.rSm, overflow: 'hidden' }}>
        {rows.map((x, i) => (
          <div key={x.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '10px 12px', borderTop: i ? `1px solid ${T.bd}` : 'none' }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 600, color: T.tx }}>
              {x.name}{x.tp ? <span style={{ fontWeight: 400, color: T.tx3, fontSize: 11 }}> · TP {x.tp}</span> : null}
            </span>
            <b style={{ fontFamily: T.mono, fontSize: 13, color: T.tx, flexShrink: 0 }}>{qty(x.qty)} {unitShort(x.unit)}</b>
          </div>
        ))}
      </div>
      {rows.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 8, fontSize: 12, color: T.tx3 }}>
          <span>Total of {rows.length} rows</span>
          <b style={{ fontFamily: T.mono, fontSize: 14, color: T.tx }}>{totalByUnit(rows.map(x => ({ unit: x.unit, qty: x.qty })))}</b>
        </div>
      )}
    </div>
  );
}
