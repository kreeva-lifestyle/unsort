// Embroidery: the sub-components the embroiderer works on, one row each like
// "Material given" (owner, 16 Dec 2026): a name, Pcs / Meter / Head, a
// number, a price per unit (compulsory, 17 Dec 2026) and an optional note.
// Each row shows its amount (number × price) and the list its total.
// A new job of a design fills in last time's names and notes by itself — only
// those two (owner, 17 Dec 2026); unit, number and price are picked fresh. A
// design typed afresh replaces them while they are left as they were; rows the
// user has changed are never replaced. Names typed on earlier jobs of every
// design are listed once 2 letters are typed, also before the design is typed
// in full (a draft saved with a short design offered none, 31 Dec 2026). Enter goes
// number → price → next row. SubList shows the saved rows on the job's page.
// The costing sheet's stitch rates (owner, 17 Dec 2026) show as a highlighted
// reference: all of them above the rows, and on a row named like a costing
// component beside its amount — never typed in for the user.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { T, S, alpha } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import SuggestInput from '../ui/SuggestInput';
import { inr, qty, shortDate, unitShort } from './jobworkModel';
import { SUB_NOTE_MAX, SUB_UNITS, subWhole, blankSub, namesFromLast, useEmbroideryMemory, useEmbroideryNames, type SubDraft } from './jobworkEmbroidery';
import { subAmount } from './jobworkImageSubs';
import { stitchFor, type RateHint } from './jobworkCosting';
import type { JobworkSubcomponent } from '../../types/database';
import { subKey } from './jobworkSubsBack';

const dashed: React.CSSProperties = { ...S.btnGhost, ...S.btnSm, minHeight: 32, borderStyle: 'dashed' };
const amountBox: React.CSSProperties = { width: 96, flexShrink: 0, textAlign: 'right', fontFamily: T.mono, fontSize: 12, color: T.tx2 };
const perUnit = (u: string) => (u === 'Pcs' ? 'pc' : u === 'Meter' ? 'm' : 'head');
const blank = (r: SubDraft) => !r.name.trim() && !r.qty.trim() && !(r.price ?? '').trim() && !(r.note ?? '').trim();
/** Number × price of a row as typed; null until both are numbers. */
const typedAmount = (r: SubDraft) => (Number(r.qty) > 0 && Number(r.price) > 0 ? subAmount({ qty: r.qty, price: r.price }) : null);
const sum = (xs: (number | null)[]) => Math.round(xs.reduce<number>((t, x) => t + (x ?? 0), 0) * 100) / 100;

export default function SubComponentRows({ sku, rows, onChange, auto, stitch }: {
  sku: string;
  rows: SubDraft[];
  onChange: (next: SubDraft[]) => void;
  /** A new job: fill last time's names and notes by itself. Off when a saved job is edited. */
  auto: boolean;
  /** The SKU's costing sheet stitch rates, shown for checking only. */
  stitch: RateHint[];
}) {
  const memory = useEmbroideryMemory(sku, true);
  const anyNames = useEmbroideryNames();
  // The rows as last filled from an earlier job, and which job that was.
  const filled = useRef<string | null>(null);
  const [from, setFrom] = useState<{ jw: number; date: string } | null>(null);
  const latest = useRef({ rows, onChange }); latest.current = { rows, onChange };
  useEffect(() => {
    if (!auto || !memory) return;
    const { rows: now, onChange: change } = latest.current;
    if (!now.every(blank) && JSON.stringify(now) !== filled.current) return;
    const next = memory.last ? namesFromLast(memory.last) : [];
    filled.current = next.length ? JSON.stringify(next) : null;
    setFrom(memory.last && next.length ? { jw: memory.last.jw_number, date: memory.last.job_date } : null);
    if (JSON.stringify(next) !== JSON.stringify(now)) change(next);
  }, [memory, auto]);

  const box = useRef<HTMLDivElement>(null);
  const set = (i: number, p: Partial<SubDraft>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const focus = (cls: string, i: number) => box.current?.querySelectorAll<HTMLInputElement>(cls)[i]?.focus();
  const add = () => { flushSync(() => onChange([...rows, blankSub(rows[rows.length - 1]?.unit)])); focus('.jw-sub-row input[aria-label^="Sub-component"]', rows.length); };
  const onward = (i: number) => { if (i < rows.length - 1) focus('.jw-sub-qty', i + 1); else if (rows[i].name.trim() && typedAmount(rows[i]) != null) add(); };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>, go: () => void) => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } };
  const names = (memory?.names ?? anyNames).filter(n => !rows.some(r => r.name.trim().toLowerCase() === n.toLowerCase()));
  const amounts = rows.map(typedAmount);
  return (
    <div ref={box}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
        <label style={{ ...S.fLabel, marginBottom: 0 }}>Sub-components</label>
        <span style={{ fontSize: 10, color: T.tx3 }}>name · unit · number · price per unit · note</span>
      </div>
      {from && rows.length > 0 && (
        <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginBottom: 6 }}>
          Names and notes from <b style={{ color: T.tx2 }}>JW #{from.jw}</b> ({shortDate(from.date)}) — type the number and price for each, or remove a row not needed.
        </div>
      )}
      {stitch.length > 0 && (
        <div role="note" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 12px', padding: '8px 10px', marginBottom: 8, borderRadius: T.r, background: alpha(T.yl, 0.08), border: `1px solid ${alpha(T.yl, 0.3)}`, fontSize: 12, color: T.tx2 }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: T.yl, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Stitch rate · costing sheet</span>
          {stitch.map(s => <span key={s.label}>{s.label} <b style={{ fontFamily: T.mono, color: T.tx }}>{inr(s.rate)}</b></span>)}
        </div>
      )}
      {rows.map((r, i) => { const ref = stitchFor(stitch, r.name), same = !!ref && Number(r.price) === ref.rate; return (<div key={i} className="jw-sub-card" style={{ marginBottom: 8 }}>
        <div className="jw-sub-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 88px 80px 96px 44px', gap: 6, alignItems: 'center', marginBottom: 4 }}>
          <SuggestInput value={r.name} onChange={v => set(i, { name: v })} options={names} minChars={2} placeholder="Sub-component — e.g. Kali" style={{ ...S.fInput, width: '100%', minWidth: 0 }} inputProps={{ 'aria-label': `Sub-component — row ${i + 1}` }} />
          <select value={r.unit} onChange={e => set(i, { unit: e.target.value })} aria-label={`Unit — row ${i + 1}`} style={{ ...S.fInput, padding: '8px 6px', cursor: 'pointer' }}>
            {SUB_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
          <input className="jw-sub-qty" value={r.qty} onChange={e => set(i, { qty: e.target.value })} onKeyDown={e => enter(e, () => focus('.jw-sub-price', i))}
            type="number" min="0" step={subWhole(r.unit) ? '1' : '0.01'} inputMode={subWhole(r.unit) ? 'numeric' : 'decimal'} enterKeyHint="next" placeholder={r.unit === 'Pcs' ? 'pcs' : r.unit === 'Head' ? 'heads' : 'meters'}
            aria-label={`Number — row ${i + 1}`} style={{ ...S.fInput, width: '100%' }} />
          <input className="jw-sub-price" value={r.price ?? ''} onChange={e => set(i, { price: e.target.value })} onKeyDown={e => enter(e, () => onward(i))}
            type="number" min="0" step="0.01" inputMode="decimal" enterKeyHint="next" placeholder={`₹ per ${perUnit(r.unit)}`}
            aria-label={`Price per ${perUnit(r.unit)} — row ${i + 1}`} style={{ ...S.fInput, width: '100%' }} />
          <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove sub-component" title="Remove"
            style={{ ...S.btnGhost, ...S.btnSm, minHeight: 36, padding: 0, color: T.re }}>&#215;</button>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input value={r.note ?? ''} onChange={e => set(i, { note: e.target.value })} maxLength={SUB_NOTE_MAX} placeholder="Note (optional) — e.g. gold zari, front panel only"
            aria-label={`Note — row ${i + 1}`} style={{ ...S.fInput, flex: 1, minWidth: 0, fontSize: 12 }} />
          {ref && <span title={`Stitch rate of ${ref.label} on the costing sheet`} style={{ flexShrink: 0, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontFamily: T.mono, whiteSpace: 'nowrap', color: same ? T.gr : T.yl, background: alpha(same ? T.gr : T.yl, 0.1), border: `1px solid ${alpha(same ? T.gr : T.yl, 0.35)}` }}>{same ? '✓ ' : ''}costing {inr(ref.rate)}</span>}
          <span aria-label={`Amount — row ${i + 1}`} style={amountBox}>{amounts[i] != null ? inr(amounts[i]) : '—'}</span>
        </div>
      </div>); })}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="jw-add" onClick={add} style={dashed}>+ Add sub-component</button>
        {rows.length > 0 && (
          <span style={{ marginLeft: 'auto', fontSize: 12, color: T.tx2 }}>
            Total{amounts.some(a => a == null) ? ' so far' : ''} <b style={{ fontFamily: T.mono, color: T.tx, fontSize: 14 }}>{inr(sum(amounts))}</b>
          </span>
        )}
      </div>
    </div>
  );
}

/** The saved rows on the job's page: "Kali — 96 pcs", with price, amount and total for those who see money. */
export function SubList({ rows, money, back = {} }: { rows: JobworkSubcomponent[]; money: boolean; back?: Record<string, number> }) {
  const amounts = rows.map(subAmount);
  // What came back of it so far (receipts, 18 Dec 2026).
  const got = (r: JobworkSubcomponent) => { const b = back[subKey(r.name)] ?? 0; return b > 0 ? <span style={{ color: T.gr, fontSize: 11, fontWeight: 600 }}> · {qty(b)} back</span> : null; };
  if (!money) return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '6px 16px' }}>
      {rows.map((r, i) => (
        <div key={i} style={{ minWidth: 0, gridColumn: r.note ? '1 / -1' : undefined }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: T.tx2, minWidth: 0 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <b style={{ fontFamily: T.mono, color: T.tx, flexShrink: 0 }}>{qty(Number(r.qty))} {unitShort(r.unit)}{got(r)}</b>
          </div>
          {r.note && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{r.note}</div>}
        </div>
      ))}
    </div>
  );
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} style={{ padding: '6px 0', borderBottom: `1px solid ${T.bd}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 13, color: T.tx2, minWidth: 0 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <span style={{ fontFamily: T.mono, flexShrink: 0 }}>{qty(Number(r.qty))} {unitShort(r.unit)}{r.price != null ? ` × ${inr(r.price)}` : ''}{got(r)}</span>
            <b style={{ fontFamily: T.mono, color: T.tx, flexShrink: 0, minWidth: 72, textAlign: 'right' }}>{amounts[i] != null ? inr(amounts[i]) : '—'}</b>
          </div>
          {r.note && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{r.note}</div>}
        </div>
      ))}
      {amounts.some(a => a != null) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, fontSize: 12, color: T.tx2 }}>
          <span>Total{amounts.some(a => a == null) ? ' (rows with a price)' : ''}</span>
          <b style={{ fontFamily: T.mono, color: T.tx, fontSize: 14 }}>{inr(sum(amounts))}</b>
        </div>
      )}
    </div>
  );
}
