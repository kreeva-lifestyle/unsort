// Embroidery: the sub-components the embroiderer works on — a name, Pcs or
// Meter, a number and an optional note (thread, placement — 16 Dec 2026), one row each, like "Material given" (owner, 16 Dec
// 2026). The next job of the same design offers last time's rows for one tap,
// worked out for this job's pieces (jobworkEmbroidery.fromLast); names typed
// on earlier jobs are offered while typing. Enter in a number box goes to the
// next row. SubList shows the saved rows on the job's page.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import SuggestInput from '../ui/SuggestInput';
import { qty, qu, shortDate, unitShort } from './jobworkModel';
import { SUB_NOTE_MAX, SUB_UNITS, subWhole, blankSub, fromLast, useEmbroideryMemory, type SubDraft } from './jobworkEmbroidery';
import type { JobworkQtyUnit, JobworkSubcomponent } from '../../types/database';

const dashed: React.CSSProperties = { ...S.btnGhost, ...S.btnSm, minHeight: 32, borderStyle: 'dashed' };
const note: React.CSSProperties = { fontSize: 11, color: T.tx3, lineHeight: 1.5 };
const list = (rows: { name: string; unit: string; qty: string | number; note?: string }[]) => rows.map(r => `${r.name} ${qty(Number(r.qty))} ${unitShort(r.unit)}${r.note?.trim() ? ` (${r.note.trim()})` : ''}`).join(' · ');

export default function SubComponentRows({ sku, rows, onChange, pieces, unit }: {
  sku: string;
  rows: SubDraft[];
  onChange: (next: SubDraft[]) => void;
  /** The job's quantity as typed and its unit: last time's rows are worked out for it. */
  pieces: string; unit: JobworkQtyUnit;
}) {
  const memory = useEmbroideryMemory(sku, true);
  const named = rows.some(r => r.name.trim());
  const last = !named ? memory?.last ?? null : null;
  const offer = last ? fromLast(last, pieces, unit) : null;
  // The button takes no tap for a moment after it appears: it pushes the rows below down.
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!last) return; const t = window.setTimeout(() => setArmed(true), 500); return () => { window.clearTimeout(t); setArmed(false); }; }, [last]);
  const box = useRef<HTMLDivElement>(null);
  const set = (i: number, p: Partial<SubDraft>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const focusRow = (i: number) => box.current?.querySelectorAll<HTMLInputElement>('.jw-mat-row > input[type="number"]')[i]?.focus();
  const add = () => { flushSync(() => onChange([...rows, blankSub(rows[rows.length - 1]?.unit)])); focusRow(rows.length); };
  const onward = (i: number) => { if (i < rows.length - 1) focusRow(i + 1); else if (rows[i].name.trim() && Number(rows[i].qty) > 0) add(); };
  const names = (memory?.names ?? []).filter(n => !rows.some(r => r.name.trim().toLowerCase() === n.toLowerCase()));
  return (
    <div ref={box}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
        <label style={{ ...S.fLabel, marginBottom: 0 }}>Sub-components</label>
        <span style={{ fontSize: 10, color: T.tx3 }}>name · unit · number · note — what is embroidered</span>
      </div>
      {last && offer && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 10px', marginBottom: 8, borderRadius: T.r, border: `1px solid ${T.bd2}`, background: T.glass1 }}>
          <div style={{ ...note, flex: '1 1 220px', minWidth: 0 }}>
            Last time on <b style={{ color: T.tx2 }}>JW #{last.jw_number}</b> ({qu(Number(last.pieces), last.qty_unit)}, {shortDate(last.job_date)}): <span style={{ color: T.tx2 }}>{list(last.rows)}</span>
            {offer.scaled && <div style={{ color: T.ac2 }}>Worked out for {qu(Number(pieces), unit)}: {list(offer.rows)}</div>}
          </div>
          <button type="button" className="touch44" onClick={() => onChange(offer.rows)} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, flexShrink: 0, transition: 'opacity .2s', ...(armed ? {} : { opacity: 0.55, pointerEvents: 'none' }) }}>
            Use these{offer.scaled ? ` for ${qu(Number(pieces), unit)}` : ''}
          </button>
        </div>
      )}
      {rows.map((r, i) => (<div key={i} style={{ marginBottom: 8 }}>
        <div className="jw-mat-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 92px 84px 44px', gap: 6, alignItems: 'center', marginBottom: 4 }}>
          <SuggestInput value={r.name} onChange={v => set(i, { name: v })} options={names} placeholder="Sub-component — e.g. Kali" style={{ ...S.fInput, width: '100%', minWidth: 0 }} inputProps={{ 'aria-label': `Sub-component — row ${i + 1}` }} />
          <select value={r.unit} onChange={e => set(i, { unit: e.target.value })} aria-label={`Unit — row ${i + 1}`} style={{ ...S.fInput, padding: '8px 6px', cursor: 'pointer' }}>
            {SUB_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
          <input value={r.qty} onChange={e => set(i, { qty: e.target.value })} onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onward(i); } }}
            type="number" min="0" step={subWhole(r.unit) ? '1' : '0.01'} inputMode={subWhole(r.unit) ? 'numeric' : 'decimal'} enterKeyHint="next" placeholder={r.unit === 'Pcs' ? 'pcs' : r.unit === 'Head' ? 'heads' : 'meters'}
            aria-label={`Number — row ${i + 1}`} style={{ ...S.fInput, width: '100%' }} />
          <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove sub-component" title="Remove"
            style={{ ...S.btnGhost, ...S.btnSm, minHeight: 36, padding: 0, color: T.re }}>&#215;</button>
        </div>
        <input value={r.note ?? ''} onChange={e => set(i, { note: e.target.value })} maxLength={SUB_NOTE_MAX} placeholder="Note (optional) — e.g. gold zari, front panel only"
          aria-label={`Note — row ${i + 1}`} style={{ ...S.fInput, width: 'calc(100% - 50px)', fontSize: 12 }} />
      </div>))}
      <button type="button" onClick={add} style={dashed}>+ Add sub-component</button>
    </div>
  );
}

/** The saved rows on the job's page: "Kali — 96 pcs". */
export function SubList({ rows }: { rows: JobworkSubcomponent[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '6px 16px' }}>
      {rows.map((r, i) => (
        <div key={i} style={{ minWidth: 0, gridColumn: r.note ? '1 / -1' : undefined }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: T.tx2, minWidth: 0 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <b style={{ fontFamily: T.mono, color: T.tx, flexShrink: 0 }}>{qty(Number(r.qty))} {unitShort(r.unit)}</b>
          </div>
          {r.note && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{r.note}</div>}
        </div>
      ))}
    </div>
  );
}
