// The job form's material list: what is given to the jobworker (fabric,
// lining, lace, cut panels…) — one row for each TP / lot, with its unit and
// its quantity, and the total at the end (owner, 4 Dec 2026: "i have
// mentioned meters i mean to say TP's of the whole 1592.50 and not unit usage
// per piece … also show total of units at the end"). The quantities come
// filled in on Send out. "Another TP" repeats the last row's material, so 16
// TPs of one fabric need its name typed once; Enter in a quantity box goes to
// the next row (adding one after the last) instead of saving the job.
// A row a costing sheet filled in still carries that sheet's usage per piece
// (it is not typed here): a line under the row offers what the whole job
// needs. A fabric line of a job started from a PO shows what goes with the
// job — the same number as in "Fabric from PO".
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import SuggestInput from '../ui/SuggestInput';
import { MATERIAL_UNITS, per, qty, totalByUnit, unitShort } from './jobworkModel';
import type { MaterialDraft } from './jobworkApi';
import type { JobworkQtyUnit } from '../../types/database';

/** The quantity typed on a row (a PO fabric keeps it as what goes with the job). */
const given = (r: MaterialDraft) => (r.po_item_id ? r.send_qty : r.qty) ?? '';
const dashed: React.CSSProperties = { ...S.btnGhost, ...S.btnSm, minHeight: 32, borderStyle: 'dashed' };

export default function MaterialRows({ rows, onChange, suggestions, locked, pieces, unit }: {
  rows: MaterialDraft[];
  onChange: (next: MaterialDraft[]) => void;
  /** Material names from the SKU's costing, offered while typing. */
  suggestions: string[];
  /** Ids of materials that already have movements — they cannot be removed. */
  locked: Set<string>;
  /** The job's quantity as typed, and whether it counts pieces or meters (for a costing row's suggestion). */
  pieces: string;
  unit?: JobworkQtyUnit;
}) {
  const set = (i: number, patch: Partial<MaterialDraft>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const give = (i: number, v: string) => set(i, rows[i].po_item_id ? { send_qty: v } : { qty: v });
  const job = Number(pieces) > 0 ? Number(pieces) : 0;
  const filled = rows.filter(r => Number(given(r)) > 0), last = rows[rows.length - 1];
  const total = totalByUnit(filled.map(r => ({ unit: r.unit, qty: Number(given(r)) })));
  const box = useRef<HTMLDivElement>(null);
  const focusRow = (i: number) => box.current?.querySelectorAll<HTMLInputElement>('.jw-mat-row > input[type="number"]')[i]?.focus();
  // The new row is drawn before the focus moves, inside the tap itself — a phone then opens its number pad.
  const another = () => { flushSync(() => onChange([...rows, { name: last.name, unit: last.unit, per_piece: '', qty: '' }])); focusRow(rows.length); };
  const onward = (i: number) => { if (i < rows.length - 1) focusRow(i + 1); else if (rows[i].name.trim() && Number(given(rows[i])) > 0) another(); };
  const fabric = last?.unit === 'Meter' || last?.unit === 'Yard';
  return (
    <div ref={box}>
      {rows.map((r, i) => { const use = Number(r.per_piece) > 0 ? Number(r.per_piece) : 0, u = unitShort(r.unit); return (
        <div key={r.id ?? `n${i}`} className="jw-mat-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 92px 84px 44px', gap: 6, alignItems: 'center', marginBottom: 6 }}>
          <SuggestInput value={r.name} onChange={v => set(i, { name: v })} options={suggestions} minChars={2} placeholder="Material — e.g. flute"
            style={{ ...S.fInput, width: '100%', minWidth: 0 }} />
          <select value={r.unit} onChange={e => set(i, { unit: e.target.value })} aria-label="Unit" style={{ ...S.fInput, padding: '8px 6px', cursor: 'pointer' }}>
            {MATERIAL_UNITS.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
          <input value={given(r)} onChange={e => give(i, e.target.value)} onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onward(i); } }}
            type="number" min="0" inputMode="decimal" enterKeyHint="next" placeholder={u === 'm' ? 'meters' : 'qty'} aria-label={`Quantity given — row ${i + 1}`} style={{ ...S.fInput, width: '100%' }} />
          <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} disabled={!!r.id && locked.has(r.id)}
            title={r.id && locked.has(r.id) ? 'Already sent or returned — cannot be removed' : 'Remove'} aria-label="Remove material"
            style={{ ...S.btnGhost, ...S.btnSm, minHeight: 36, padding: 0, opacity: r.id && locked.has(r.id) ? 0.3 : 1, color: T.re }}>&#215;</button>
          {r.link && !r.id && <div style={{ gridColumn: '1 / -1', marginTop: -2, fontSize: 11, color: T.tx3 }}>From {r.link.label}</div>}
          {use > 0 && job > 0 && !(Number(given(r)) > 0) && (
            <div style={{ gridColumn: '1 / -1' }}>
              <button type="button" className="touch44" onClick={() => give(i, qty(use * job))}
                style={{ background: 'none', border: 'none', padding: '2px 0', fontSize: 11, color: T.ac2, cursor: 'pointer', fontFamily: T.sans, textAlign: 'left' }}>
                Costing: {qty(use)} {u} per {per(unit)} — use {qty(use * job)} {u}
              </button>
            </div>
          )}
        </div>
      ); })}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 8px' }}>
        {last?.name.trim() && <button type="button" className="jw-add" onClick={another} style={dashed}>{fabric ? '+ Another TP' : '+ Same again'}</button>}
        <button type="button" className="jw-add" onClick={() => onChange([...rows, { name: '', unit: 'Meter', per_piece: '', qty: '' }])} style={dashed}>+ Add material</button>
        {total && (
          <span style={{ marginLeft: 'auto', fontSize: 12, color: T.tx3 }}>
            Total{filled.length > 1 ? ` of ${filled.length} rows` : ''} <b style={{ fontFamily: T.mono, fontSize: 14, fontWeight: 700, color: T.tx, marginLeft: 6 }}>{total}</b>
          </span>
        )}
      </div>
    </div>
  );
}
