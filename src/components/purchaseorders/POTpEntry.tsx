// TPs on a fabric line of the Receive sheet (owner, 16 Dec 2026: "give option
// to record TP's if user wish to enter in while receiving PO incase the PO is
// made for fabric"). Optional: a line without TPs is received as one lot, as
// before. With TPs, "Arrived now" is their total and the receipt keeps each
// one (receive_po_items checks they add up), so Jobwork can give them out one
// by one. Enter in a TP box goes to the next, adding one after the last.
// The header keeps a running total against what the order still expects
// (owner, 16 Dec 2026: "on adding TP it should show remaining").
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { fmtQty, unitOf } from './poStats';

/** The typed TPs as numbers (blank boxes left out); null = a box holds something that is not a quantity above 0. */
export function tpNumbers(tps: string[] | undefined): number[] | null {
  const typed = (tps ?? []).map(s => s.trim()).filter(Boolean);
  const nums = typed.map(Number);
  return nums.every(n => Number.isFinite(n) && n > 0 && Math.round(n * 1000) / 1000 === n) ? nums : null;
}
/** "40 · 38.5 · 40" */
export const tpList = (tps: number[]) => tps.map(fmtQty).join(' · ');

const dashed: React.CSSProperties = { ...S.btnGhost, ...S.btnSm, minHeight: 32, borderStyle: 'dashed', fontSize: 11 };

export default function POTpEntry({ label, unit, remaining, tps, onChange }: {
  label: string;
  /** What the order still expects on this line before this delivery. */
  remaining: number;
  unit: string | null | undefined;
  /** undefined = TPs not opened for this line. */
  tps: string[] | undefined;
  onChange: (tps: string[] | undefined) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const u = unitOf(unit);
  const focus = (i: number) => box.current?.querySelectorAll<HTMLInputElement>('input')[i]?.focus();
  const add = () => { flushSync(() => onChange([...(tps ?? []), ''])); focus((tps ?? []).length); };
  if (!tps) return (
    <button type="button" className="touch44" onClick={() => { flushSync(() => onChange([''])); focus(0); }} style={{ ...dashed, flex: '1 0 100%', justifyContent: 'flex-start' }}>+ Enter TPs (each than / lot)</button>
  );
  const nums = tpNumbers(tps), total = nums ? Math.round(nums.reduce((a, b) => a + b, 0) * 1000) / 1000 : null;
  const left = total == null ? null : Math.round((remaining - total) * 1000) / 1000;
  return (
    <div ref={box} style={{ flex: '1 0 100%', display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 8, border: `1px solid ${T.bd2}`, background: 'rgba(255,255,255,0.02)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2px 8px', fontSize: 11, color: T.tx3 }}>
        <span style={{ whiteSpace: 'nowrap' }}>TPs · {u}</span>
        <span style={{ textAlign: 'right' }}>{!nums ? <span style={{ color: T.re }}>A TP must be a number above 0</span>
          : !nums.length ? <>Remaining <b style={{ fontFamily: T.mono, color: T.yl, fontSize: 13 }}>{fmtQty(remaining)} {u}</b></>
          : <>Total <b style={{ fontFamily: T.mono, color: T.tx, fontSize: 13 }}>{fmtQty(total ?? 0)} {u}</b> in {nums.length} TP{nums.length === 1 ? '' : 's'} · {left != null && left < 0
            ? <span style={{ color: T.yl, whiteSpace: 'nowrap' }}><b style={{ fontFamily: T.mono }}>{fmtQty(-left)} {u}</b> over the order</span>
            : left ? <span style={{ color: T.yl, whiteSpace: 'nowrap' }}><b style={{ fontFamily: T.mono }}>{fmtQty(left)} {u}</b> remaining</span> : <span style={{ color: T.gr }}>all of it</span>}</>}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 6 }}>
        {tps.map((v, i) => (
          <div key={i} style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 10, color: T.tx3, fontFamily: T.mono, pointerEvents: 'none' }}>{i + 1}</span>
            <input value={v} onChange={e => onChange(tps.map((x, j) => (j === i ? e.target.value : x)))} inputMode="decimal" enterKeyHint="next" placeholder={u} aria-label={`TP ${i + 1} — ${label}`}
              onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (i < tps.length - 1) focus(i + 1); else if (Number(v) > 0) add(); } }}
              style={{ ...S.fInput, width: '100%', paddingLeft: 24, paddingRight: 26, fontFamily: T.mono, textAlign: 'right' }} />
            <button type="button" onClick={() => onChange(tps.length > 1 ? tps.filter((_, j) => j !== i) : undefined)} aria-label={`Remove TP ${i + 1}`}
              style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: T.tx3, cursor: 'pointer', fontSize: 14, padding: '4px 6px', minHeight: 28 }}>&#215;</button>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={add} style={dashed}>+ TP</button>
        <button type="button" onClick={() => onChange(undefined)} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, fontSize: 11, color: T.tx3 }}>No TPs — one lot</button>
      </div>
    </div>
  );
}
