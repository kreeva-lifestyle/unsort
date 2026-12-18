// Receive on an embroidery job: each sub-component the jobworker was given to
// make, how much came back so far and how much is still to come, with a box
// for what comes back now (owner, 18 Dec 2026). A tap on "… to come" fills it.
// The Receive box checks the numbers; the server checks them again.
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { qty } from './jobworkModel';
import { subKey, subUnitWord } from './jobworkSubsBack';

export default function ReceiveSubs({ rows, back, value, onChange, onEnter }: {
  /** The job's sub-components, one per name (subsToMake). */
  rows: { name: string; unit: string; qty: number }[];
  /** Received so far, by name (subsBack). */
  back: Record<string, number>;
  value: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  onEnter: () => void;
}) {
  if (!rows.length) return null;
  return (
    <div>
      <label style={S.fLabel}>Sub-components received</label>
      {rows.map(r => {
        const k = subKey(r.name), got = back[k] ?? 0, left = Math.max(0, Math.round((r.qty - got) * 100) / 100), u = subUnitWord(r.unit);
        return (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 120px', gap: 10, alignItems: 'center', marginBottom: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.name} <span style={{ fontWeight: 400, color: T.tx3, fontSize: 11 }}>{qty(r.qty)} {u} given to make{got > 0 ? ` · ${qty(got)} back` : ''}</span>
              </div>
              <button type="button" className="touch44" disabled={left <= 0} onClick={() => onChange({ ...value, [k]: String(left) })}
                style={{ background: 'none', border: 'none', padding: '4px 0', fontSize: 11, color: left > 0 ? T.ac2 : T.gr, cursor: left > 0 ? 'pointer' : 'default', fontFamily: T.sans }}>
                {left > 0 ? `${qty(left)} ${u} still to come` : `all ${qty(r.qty)} ${u} back`}
              </button>
            </div>
            <input value={value[k] ?? ''} onChange={e => onChange({ ...value, [k]: e.target.value })}
              onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); onEnter(); } }}
              type="number" min="0" inputMode={r.unit === 'Meter' ? 'decimal' : 'numeric'} placeholder="0" aria-label={`${r.name} received`}
              style={{ ...S.fInput, width: '100%', height: 44, fontSize: 15 }} />
          </div>
        );
      })}
    </div>
  );
}
