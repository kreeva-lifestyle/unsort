// One item card of the PO form, as drawn on the phone design (owner, 27 Dec
// 2026): its number, the SKU and remove button, then labelled boxes — name,
// fabric code, what the fabric is for, quantity, unit and rate — and under
// them the line's money. Presentation only: POItemRows owns every rule and
// hands in the parts that carry their own (earlier orders, the costing sheet,
// "Fabric is for", the last price) ready-made. A box a save refused shows red
// with the reason under it (poProblems).
import { useId, type ReactNode } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import SkuInput from '../ui/SkuInput';
import SuggestInput from '../ui/SuggestInput';
import { card, lbl, lblBad, bad, badText, badge, money } from './poFormStyle';
import type { RowProblems } from './poProblems';
import type { FormItem } from './POItemRows';

const UNIT_OPTIONS = ['Meter', 'Piece', 'Dozen'];
const num = (s: string) => { const n = parseFloat(s); return isNaN(n) ? 0 : n; };
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });
const bin = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>;
const field = (extra?: React.CSSProperties): React.CSSProperties => ({ ...S.fInput, width: '100%', minWidth: 0, ...extra });

export default function POItemCard({ it, i, fabric, skuRequired, locked, forPieces, codes, names, problems, history, costing, chips, part, lastRate, onSku, onChange, onRemove }: {
  it: FormItem; i: number;
  fabric: boolean; skuRequired: boolean;
  /** The only line, or one with goods in: it cannot be removed here. */
  locked: boolean;
  forPieces: string;
  codes: string[];
  /** Item names used on earlier orders of this type: the name box lists them once 2 letters are typed. */
  names: string[];
  problems: RowProblems;
  history: ReactNode; costing: ReactNode; chips: ReactNode; part: ReactNode; lastRate: ReactNode;
  onSku: (v: string) => void;
  onChange: (patch: Partial<FormItem>) => void;
  onRemove: () => void;
}) {
  const p = problems;
  const id = useId();
  const qty = num(it.quantity), amt = qty * num(it.rate);
  const marked = Object.keys(p).length > 0;
  // A revision: how much of this line has arrived, and what it was ordered at before this revision.
  const was = it.ordered !== undefined && it.ordered !== qty && it.quantity.trim() !== '' ? it.ordered : null;
  return (
    <article style={{ ...card, padding: 14, ...(marked ? { borderColor: alpha(T.re, 0.45) } : {}) }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={marked ? { ...badge, color: T.re, borderColor: alpha(T.re, 0.4) } : badge}>{i + 1}</span>
        {/* sizes off (owner's call): POs order fabric/job work at the parent-design level. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <SkuInput value={it.sku} onChange={onSku} sizes={false} minChars={2} placeholder={skuRequired ? 'SKU *' : 'SKU'} style={field({ fontFamily: T.mono, ...(p.sku ? bad : {}) })} />
        </div>
        {was !== null && <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: alpha(T.yl, 0.12), color: T.yl, whiteSpace: 'nowrap', flexShrink: 0 }}>was {fmt(was)}</span>}
        <button type="button" onClick={onRemove} disabled={locked} title={it.received ? 'Goods already arrived on this line — cancel its balance from the order' : undefined} aria-label="Remove item"
          style={{ ...S.btnIcon, width: 44, height: 44, border: 'none', background: 'none', color: T.re, cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.25 : 0.8 }}>{bin}</button>
      </div>
      {p.sku && <p style={{ ...badText, marginTop: -6 }}>{p.sku}</p>}
      {costing}
      {history}
      <div style={{ display: 'grid', gridTemplateColumns: fabric ? 'minmax(0, 1.4fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <label htmlFor={`${id}-n`} style={p.name ? lblBad : lbl}>{fabric ? 'Fabric name *' : 'Item name *'}</label>
          <SuggestInput value={it.item_name} onChange={v => onChange({ item_name: v })} options={names} minChars={2} placeholder={fabric ? 'Fabric name *' : 'Item name *'}
            style={field(p.name ? bad : undefined)} inputProps={{ id: `${id}-n`, ...(p.name ? { 'aria-invalid': true } : {}) }} />
        </div>
        {fabric && (
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-c`} style={p.code ? lblBad : lbl}>Fabric code *</label>
            <SuggestInput value={it.fabric_code} onChange={v => onChange({ fabric_code: v })} options={codes} minChars={2} placeholder="Fabric code *"
              style={field({ fontFamily: T.mono, ...(p.code ? bad : {}) })} inputProps={{ id: `${id}-c`, 'aria-label': 'Fabric code', ...(p.code ? { 'aria-invalid': true } : {}) }} />
          </div>
        )}
      </div>
      {(p.name || p.code) && <p style={{ ...badText, marginTop: -6 }}>{[p.name, p.code].filter(Boolean).join(' · ')}</p>}
      {chips}
      {part}
      {p.part && <p style={{ ...badText, marginTop: -6 }}>{p.part}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <label htmlFor={`${id}-q`} style={p.qty ? lblBad : lbl}>Qty *</label>
          <input id={`${id}-q`} value={it.quantity} onChange={e => onChange({ quantity: e.target.value })} onKeyDown={e => numericKeyDown(e)} inputMode="decimal" placeholder="Qty" aria-invalid={p.qty ? true : undefined} style={field({ fontFamily: T.mono, ...(p.qty ? bad : {}) })} />
        </div>
        <div style={{ minWidth: 0 }}>
          <label htmlFor={`${id}-u`} style={lbl}>Unit</label>
          <select id={`${id}-u`} value={it.unit} onChange={e => onChange({ unit: e.target.value })} style={field({ color: it.unit ? T.tx : T.tx3 })}>
            <option value="">Unit</option>
            {it.unit && !UNIT_OPTIONS.includes(it.unit) && <option value={it.unit}>{it.unit}</option>}
            {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
        <div style={{ minWidth: 0 }}>
          <label htmlFor={`${id}-r`} style={p.rate ? lblBad : lbl}>Rate ₹</label>
          <input id={`${id}-r`} value={it.rate} onChange={e => onChange({ rate: e.target.value })} onKeyDown={e => numericKeyDown(e)} inputMode="decimal" placeholder="Rate" aria-invalid={p.rate ? true : undefined} style={field({ fontFamily: T.mono, ...(p.rate ? bad : {}) })} />
        </div>
      </div>
      {(p.qty || p.rate) && <p style={{ ...badText, marginTop: -6 }}>{[p.qty, p.rate].filter(Boolean).join(' · ')}</p>}
      {lastRate}
      {!!it.received && qty > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: T.tx2, marginBottom: 6 }}><span>Received</span><span style={{ fontFamily: T.mono }}>{fmt(it.received)} of {fmt(qty)} {it.unit}</span></div>
          <div aria-hidden="true" style={{ height: 6, borderRadius: 999, background: T.glass2, overflow: 'hidden' }}><div style={{ width: `${Math.min(100, (it.received / qty) * 100)}%`, height: '100%', borderRadius: 999, background: T.gr }} /></div>
        </div>
      )}
      {!!it.buffer && qty > 0 && (
        <div style={{ alignSelf: 'flex-start', fontSize: 12, lineHeight: 1.35, padding: '5px 10px', borderRadius: 10, background: T.ac3, color: T.ac2 }}>
          {fmt(Math.max(0, qty - it.buffer))} {it.unit} for {forPieces.trim() ? `${forPieces} pcs` : 'the plan'} + {fmt(Math.min(it.buffer, qty))} buffer = {fmt(qty)} {it.unit}
        </div>
      )}
      {(!!it.received || amt > 0) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12 }}>
          <span style={{ color: T.gr }}>{it.received ? `${it.received} already received — a cut stops there` : ''}</span>
          {amt > 0 && <span style={{ fontFamily: T.mono, fontSize: 14, fontWeight: 600, color: T.tx }}>= {money(amt)}</span>}
        </div>
      )}
    </article>
  );
}
