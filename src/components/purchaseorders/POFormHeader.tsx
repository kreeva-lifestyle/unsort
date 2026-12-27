// The head of the PO form, as two cards (owner, 27 Dec 2026, phone design):
// the vendor, then the order — type (Fabric / Material as two buttons), PO
// date, expected date and "for how many pcs" or Lump sum: one or the other,
// never both (owner, 27 Dec 2026). Payment terms are no longer asked (owner,
// 27 Dec 2026: "not needed as of now").
// On a revision the vendor, type and PO date are shown but locked — they stay
// as raised. A save refused for the vendor (not in Contacts, or no phone) says
// so right at the vendor box; contacts are added only on the Contacts page
// (owner, 27 Dec 2026). Split out of
// POForm so that file stays under the 200-line limit; the form owns the state.
// "For how many pcs" is one count for all the order's designs together
// (owner, 30 Nov 2026); with more than one design the box says so.
// Design touches (owner, 27 Dec 2026, "Build those 4 design touches"): a vendor
// picked from Contacts shows as a card with Change (Keep puts it back); the
// type, once known with the vendor, is one line with Change ("minimalize UI
// noise"); and
// once vendor and order are complete and scrolled past, both fold into one
// line with Edit (usePoFold). A revision never folds.
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import VendorPicker from './VendorPicker';
import TopVendorChips from './TopVendorChips';
import POVendorCard from './POVendorCard';
import DateInput from '../ui/DateInput';
import { useFoldWhenPast } from './usePoFold';
import { shortDate } from './POHeaderInfo';
import { card, secTitle, lbl, lblBad, bad, badText, meta, seg, chip } from './poFormStyle';
import { PO_TYPES, PO_TYPE_LABELS } from '../../types/database';
import type { PurchaseOrderType } from '../../types/database';

type Vendor = { id: string | null; name: string; phone: string };
const tick = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>;
export const lockIcon = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="Locked" role="img"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>;

export default function POFormHeader({ amend, editing, vendor, onPickVendor, vendorError, vendorTry, poType, onType, poDate, onPoDate, expectedDate, onExpected, forPieces, onPieces, lumpSum, onLumpSum, typeMissing, piecesProblem, designs, addToast, scrollRoot, startFolded }: {
  amend: boolean; editing: boolean;
  /** The form's scroll box (the fold watches it), and whether an already complete head starts folded (an order opened, copied or raised). */
  scrollRoot: RefObject<HTMLDivElement | null>; startFolded: boolean;
  vendor: Vendor; onPickVendor: (v: Vendor) => void;
  /** Why the last save was refused for the vendor ('' when it was not), and how often that happened (the box scrolls into view). */
  vendorError: string; vendorTry: number;
  poType: PurchaseOrderType | ''; onType: (t: PurchaseOrderType | '') => void;
  poDate: string; onPoDate: (v: string) => void;
  expectedDate: string; onExpected: (v: string) => void;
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
  // The vendor before Change: "Keep" puts it back until another one is picked.
  const [before, setBefore] = useState<Vendor | null>(null);
  // The type's two buttons, opened again with Change once the type is known.
  const [typeOpen, setTypeOpen] = useState(false);
  // Complete = nothing here that a save would refuse: a contact with a phone, a type, a piece count or Lump sum.
  const pcs = Number(forPieces);
  const complete = !amend && !!vendor.id && vendor.phone.replace(/\D/g, '').length >= 10 && !vendorError && !!poType && (lumpSum || (Number.isInteger(pcs) && pcs > 0));
  const wrapRef = useRef<HTMLDivElement>(null);
  const fold = useFoldWhenPast(wrapRef, scrollRoot, complete, startFolded);
  // Edit takes the cursor to the first button of the opened cards (Change), never into a box (no keyboard pops up).
  const focusOpened = useRef(false);
  useEffect(() => {
    if (fold.folded || !focusOpened.current) return;
    focusOpened.current = false;
    wrapRef.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true });
  }, [fold.folded]);
  if (fold.folded) return (
    <div ref={wrapRef}>
      <button type="button" aria-expanded={false} onClick={() => { focusOpened.current = true; fold.open(); }}
        style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 12, padding: '10px 8px 10px 14px', width: '100%', textAlign: 'left', color: T.tx, fontFamily: T.sans, cursor: 'pointer' }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{vendor.name} · {poType ? PO_TYPE_LABELS[poType] : ''}</span>
          <span style={{ display: 'block', fontSize: 13, color: T.tx2, marginTop: 2 }}>{[lumpSum ? 'Lump sum' : `For ${pcs} pcs`, [shortDate(poDate), shortDate(expectedDate)].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')}</span>
        </span>
        <span style={chip}>Edit</span>
      </button>
    </div>
  );
  return (
    <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section ref={vendorRef} style={card}>
        <h3 style={secTitle}>Vendor{amend ? '' : ' *'}</h3>
        {/* Above the box: the picker's list opens below it. */}
        {vendorError && <div role="alert" style={{ fontSize: 12, color: T.re, lineHeight: 1.45 }}>{vendorError}</div>}
        {amend ? <POVendorCard name={vendor.name} phone={vendor.phone} lock={lockIcon} />
          : vendor.id ? <POVendorCard name={vendor.name} phone={vendor.phone} onChange={() => { setBefore(vendor); onPickVendor({ id: null, name: '', phone: '' }); }} />
          : <VendorPicker value={vendor.name} phone={vendor.phone} onPick={onPickVendor} addToast={addToast} />}
        {!editing && !vendor.name.trim() && <TopVendorChips onPick={onPickVendor} />}
        {!amend && !vendor.id && before?.id && <button type="button" onClick={() => { onPickVendor(before); setBefore(null); }}
          style={{ alignSelf: 'flex-start', minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: T.ac2, fontFamily: T.sans, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Keep {before.name}</button>}
      </section>

      <section style={card}>
        <h3 style={secTitle}>Order</h3>
        <div>
          <span id={`${id}-type`} style={typeMissing ? lblBad : lbl}>Type *</span>
          {/* Known once the vendor is picked (their last order fills it): one line, with Change — less to read (owner, 27 Dec 2026). */}
          {poType && !typeOpen && (amend || !!vendor.id) ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
              <span style={{ flex: 1, minWidth: 0, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 600, color: T.tx }}>{tick}{PO_TYPE_LABELS[poType]}</span>
              {amend ? <span style={{ color: T.tx2, display: 'inline-flex' }}>{lockIcon}</span>
                : <button type="button" onClick={() => setTypeOpen(true)} aria-label="Change type" style={chip}>Change</button>}
            </div>
          ) : (
            <div role="radiogroup" aria-labelledby={`${id}-type`} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {PO_TYPES.map(t => (
                <button key={t} type="button" role="radio" aria-checked={poType === t} onClick={() => { if (t !== poType) onType(t); setTypeOpen(false); }}
                  style={{ ...seg(poType === t), ...(typeMissing ? bad : {}) }}>{poType === t && tick}{PO_TYPE_LABELS[t]}</button>
              ))}
            </div>
          )}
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
        <div>
          <div style={{ minWidth: 0 }}>
            <label htmlFor={`${id}-pcs`} style={piecesProblem ? lblBad : lbl}>For how many pcs?{lumpSum ? '' : ' *'}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <input id={`${id}-pcs`} value={forPieces} onChange={e => onPieces(e.target.value.replace(/\D/g, ''))} onKeyDown={e => numericKeyDown(e)} inputMode="numeric" placeholder={lumpSum ? 'Lump sum' : 'e.g. 120'} aria-label="For how many pieces" required={!lumpSum} disabled={lumpSum} aria-invalid={piecesProblem ? true : undefined}
                style={{ ...S.fInput, flex: 1, minWidth: 0, maxWidth: 170, fontFamily: T.mono, ...(lumpSum ? { opacity: 0.5 } : {}), ...(piecesProblem ? bad : {}) }} />
              {/* One or the other: a lump-sum order is priced as a whole and has no piece count (switching it on clears the count). */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: lumpSum ? T.tx : T.tx2, flexShrink: 0 }}>
                <input type="checkbox" role="switch" className="po-switch" checked={lumpSum} onChange={e => onLumpSum(e.target.checked)} />Lump sum
              </label>
            </div>
            {piecesProblem && <p style={badText}>{piecesProblem}</p>}
            <p style={{ ...meta, fontSize: 11, margin: '6px 0 0' }}>{[lumpSum && 'lump sum — priced as a whole, no piece count', designs > 1 && (designs === 2 ? 'for both designs together' : `for all ${designs} designs together`), 'not shown on the shared or printed PO'].filter(Boolean).join('; ')}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
