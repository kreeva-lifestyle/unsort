// The head of the PO form, as two cards (owner, 27 Dec 2026, phone design):
// the vendor, then the order — type (Fabric / Material as two buttons), PO
// date, expected date, payment terms and "for how many pcs" (with Lump sum).
// On a revision the vendor, type and PO date are shown but locked — they stay
// as raised. A save refused for the vendor (not in Contacts, or no phone) says
// so right at the vendor box and opens "Add new vendor" there. Split out of
// POForm so that file stays under the 200-line limit; the form owns the state.
// "For how many pcs" is one count for all the order's designs together
// (owner, 30 Nov 2026); with more than one design the box says so.
import { useEffect, useId, useRef } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import VendorPicker from './VendorPicker';
import TopVendorChips from './TopVendorChips';
import DateInput from '../ui/DateInput';
import { card, secTitle, lbl, lblBad, bad, badText, meta, seg } from './poFormStyle';
import { PO_TYPES, PO_TYPE_LABELS } from '../../types/database';
import type { PurchaseOrderType } from '../../types/database';

type Vendor = { id: string | null; name: string; phone: string };
const tick = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>;
export const lockIcon = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="Locked" role="img"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>;

export default function POFormHeader({ amend, editing, vendor, onPickVendor, vendorError, vendorTry, addSignal, poType, onType, poDate, onPoDate, expectedDate, onExpected, paymentTerms, onTerms, forPieces, onPieces, lumpSum, onLumpSum, typeMissing, piecesProblem, designs, addToast }: {
  amend: boolean; editing: boolean;
  vendor: Vendor; onPickVendor: (v: Vendor) => void;
  /** Why the last save was refused for the vendor ('' when it was not); how often that happened (the box scrolls into view);
   *  and how often for a typed name with no contact (the picker opens "Add new vendor"). */
  vendorError: string; vendorTry: number; addSignal: number;
  poType: PurchaseOrderType | ''; onType: (t: PurchaseOrderType | '') => void;
  poDate: string; onPoDate: (v: string) => void;
  expectedDate: string; onExpected: (v: string) => void;
  paymentTerms: string; onTerms: (v: string) => void;
  forPieces: string; onPieces: (v: string) => void;
  lumpSum: boolean; onLumpSum: (v: boolean) => void;
  /** Save was tried without a type: the two buttons show red. */
  typeMissing: boolean;
  /** Save was tried and the piece count is missing or not a whole number: the box shows red with this line. */
  piecesProblem: string;
  /** How many designs the order's lines carry: the count is for all of them together. */
  designs: number;
  addToast: (m: string, t?: string) => void;
}) {
  const vendorRef = useRef<HTMLElement>(null);
  useEffect(() => { if (vendorTry) vendorRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [vendorTry]);
  const id = useId();
  return (
    <>
      <section ref={vendorRef} style={card}>
        <h3 style={secTitle}>Vendor{amend ? '' : ' *'}</h3>
        {/* Above the box: the picker's list opens below it. */}
        {vendorError && <div role="alert" style={{ fontSize: 12, color: T.re, lineHeight: 1.45 }}>{vendorError}</div>}
        {amend
          ? <div style={{ ...S.fInput, height: 'auto', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, color: T.tx2 }}><b style={{ color: T.tx, flex: 1, minWidth: 0 }}>{vendor.name}</b>{vendor.phone && <span style={{ fontFamily: T.mono, fontSize: 12, color: T.tx2 }}>{vendor.phone}</span>}<span style={{ color: T.tx2, display: 'inline-flex' }}>{lockIcon}</span></div>
          : <VendorPicker value={vendor.name} phone={vendor.phone} onPick={onPickVendor} addToast={addToast} addSignal={addSignal} />}
        {!editing && !vendor.name.trim() && <TopVendorChips onPick={onPickVendor} />}
      </section>

      <section style={card}>
        <h3 style={secTitle}>Order</h3>
        <div>
          <span id={`${id}-type`} style={typeMissing ? lblBad : lbl}>Type *</span>
          <div role="radiogroup" aria-labelledby={`${id}-type`} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {PO_TYPES.map(t => (
              <button key={t} type="button" role="radio" aria-checked={poType === t} disabled={amend} onClick={() => { if (t !== poType) onType(t); }}
                style={{ ...seg(poType === t, amend), ...(typeMissing ? bad : {}) }}>{poType === t && tick}{PO_TYPE_LABELS[t]}{amend && poType === t && <span style={{ display: 'inline-flex', marginLeft: 2 }}>{lockIcon}</span>}</button>
            ))}
          </div>
          {typeMissing && <p style={badText}>Select a PO type — Fabric or Material</p>}
          {!poType && !typeMissing && <p style={{ ...meta, margin: '6px 0 0' }}>Fabric asks for a fabric code and what it is for. Material asks for the item.</p>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-date`} style={lbl}>PO Date</label>
            <DateInput id={`${id}-date`} value={poDate} onChange={e => onPoDate(e.target.value)} disabled={amend} style={{ width: '100%', opacity: amend ? 0.6 : 1 }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-exp`} style={lbl}>Expected</label>
            <DateInput id={`${id}-exp`} value={expectedDate} onChange={e => onExpected(e.target.value)} style={{ width: '100%' }} />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-terms`} style={lbl}>Payment terms</label>
            <input id={`${id}-terms`} value={paymentTerms} onChange={e => onTerms(e.target.value)} placeholder="e.g. 30 days" style={S.fInput} />
          </div>
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-pcs`} style={piecesProblem ? lblBad : lbl}>For how many pcs?{lumpSum ? '' : ' *'}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <input id={`${id}-pcs`} value={forPieces} onChange={e => onPieces(e.target.value.replace(/\D/g, ''))} onKeyDown={e => numericKeyDown(e)} inputMode="numeric" placeholder={lumpSum ? 'optional' : 'e.g. 120'} aria-label="For how many pieces" required={!lumpSum} aria-invalid={piecesProblem ? true : undefined}
                style={{ ...S.fInput, flex: 1, minWidth: 0, maxWidth: 170, fontFamily: T.mono, ...(piecesProblem ? bad : {}) }} />
              {/* The switch makes the count optional: a lump-sum order is priced as a whole. */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: lumpSum ? T.tx : T.tx2, flexShrink: 0 }}>
                <input type="checkbox" role="switch" className="po-switch" checked={lumpSum} onChange={e => onLumpSum(e.target.checked)} />Lump sum
              </label>
            </div>
            {piecesProblem && <p style={badText}>{piecesProblem}</p>}
            <p style={{ ...meta, fontSize: 11, margin: '6px 0 0' }}>{[lumpSum && 'lump sum — priced as a whole', designs > 1 && (designs === 2 ? 'for both designs together' : `for all ${designs} designs together`), 'not shown on the shared or printed PO'].filter(Boolean).join('; ')}</p>
          </div>
        </div>
      </section>
    </>
  );
}
