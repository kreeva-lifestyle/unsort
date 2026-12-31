// The foot of the PO form (phone design, owner 27 Dec 2026): one card with the
// optional discount / tax / other charges and the notes, each opened by a row,
// then the totals card. Split out of POForm so that file stays under the
// 200-line limit; the form owns the state. The charges are saved whether or
// not their row is open (poFormSave), so the total always counts them.
import { useState } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { card, secTitle, lbl, lblBad, bad, badText, meta, seg, openRow, openWord, money } from './poFormStyle';
import { usePressToggle } from '../../hooks/usePressToggle';

export interface Charges { discountType: 'flat' | 'percentage'; discountValue: string; taxPercent: string; otherCharges: string }

const amount: React.CSSProperties = { fontFamily: T.mono, fontSize: 13, color: T.tx2, minWidth: 80, textAlign: 'right', flexShrink: 0 };
const numBox = (wrong: string): React.CSSProperties => ({ ...S.fInput, flex: 1, minWidth: 0, fontFamily: T.mono, ...(wrong ? bad : {}) });

export default function POFormCharges({ show, onToggle, charges, onCharges, notes, onNotes, totals, lines, discountProblem, taxProblem }: {
  show: boolean; onToggle: () => void;
  charges: Charges; onCharges: (patch: Partial<Charges>) => void;
  notes: string; onNotes: (v: string) => void;
  totals: { subtotal: number; discAmt: number; taxAmt: number; other: number; grand: number };
  /** How many lines the order has, for the subtotal's label. */
  lines: number;
  /** What a save would refuse here ('' when nothing). */
  discountProblem: string; taxProblem: string;
}) {
  // Notes open by themselves when the order already has some.
  const [notesOpen, setNotesOpen] = useState(!!notes.trim());
  const press = usePressToggle(onToggle);   // answers the press itself, like the In stock arrow (31 Dec 2026)
  const line = (label: string, value: string) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, color: T.tx2 }}><span>{label}</span><span style={{ fontFamily: T.mono }}>{value}</span></div>;
  return (
    <>
      <section style={{ ...card, padding: '4px 16px', gap: 0 }}>
        <button type="button" {...press} aria-expanded={show} style={{ ...openRow, borderBottom: show ? 'none' : `1px solid ${T.bd}` }}>
          Discount, tax, other charges<span style={openWord}>{show ? '− Hide' : '+ Add'}</span>
        </button>
        {show && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 0 16px', borderBottom: `1px solid ${T.bd}` }}>
            <div>
              <span style={discountProblem ? lblBad : lbl}>Discount</span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div role="radiogroup" aria-label="Discount in" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 48px)', gap: 6, flexShrink: 0 }}>
                  <button type="button" role="radio" aria-checked={charges.discountType === 'flat'} onClick={() => onCharges({ discountType: 'flat' })} style={seg(charges.discountType === 'flat')}>₹</button>
                  <button type="button" role="radio" aria-checked={charges.discountType === 'percentage'} onClick={() => onCharges({ discountType: 'percentage' })} style={seg(charges.discountType === 'percentage')}>%</button>
                </div>
                <input value={charges.discountValue} onChange={e => onCharges({ discountValue: e.target.value })} onKeyDown={e => numericKeyDown(e)} inputMode="decimal" placeholder="0" aria-label="Discount" aria-invalid={discountProblem ? true : undefined} style={numBox(discountProblem)} />
                <span style={amount}>{totals.discAmt > 0 ? `− ${money(totals.discAmt)}` : ''}</span>
              </div>
              {discountProblem && <p style={badText}>{discountProblem}</p>}
            </div>
            <div>
              <span style={taxProblem ? lblBad : lbl}>Tax %</span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input value={charges.taxPercent} onChange={e => onCharges({ taxPercent: e.target.value })} onKeyDown={e => numericKeyDown(e)} inputMode="decimal" placeholder="0" aria-label="Tax %" aria-invalid={taxProblem ? true : undefined} style={numBox(taxProblem)} />
                <span style={amount}>{totals.taxAmt > 0 ? `+ ${money(totals.taxAmt)}` : ''}</span>
              </div>
              {taxProblem && <p style={badText}>{taxProblem}</p>}
            </div>
            <div>
              <span style={lbl}>Other charges ₹</span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input value={charges.otherCharges} onChange={e => onCharges({ otherCharges: e.target.value })} onKeyDown={e => numericKeyDown(e)} inputMode="decimal" placeholder="0" aria-label="Other charges" style={numBox('')} />
                <span style={amount}>{totals.other > 0 ? `+ ${money(totals.other)}` : ''}</span>
              </div>
              <p style={{ ...meta, fontSize: 11, margin: '6px 0 0' }}>Transport, packing — anything not on an item line</p>
            </div>
          </div>
        )}
        {notesOpen
          ? <div style={{ padding: '12px 0 16px' }}>
              <label style={lbl}>Notes</label>
              <textarea value={notes} onChange={e => onNotes(e.target.value)} rows={3} placeholder="Optional notes for this order…" style={{ ...S.fInput, width: '100%', height: 'auto', minHeight: 72, resize: 'vertical', fontFamily: T.sans, padding: '10px 12px' }} />
              <p style={{ ...meta, fontSize: 11, margin: '6px 0 0' }}>Shown on the printed PO</p>
            </div>
          : <button type="button" onClick={() => setNotesOpen(true)} aria-expanded={false} style={openRow}>Notes<span style={openWord}>+ Add</span></button>}
      </section>

      <section style={{ ...card, padding: '14px 16px', gap: 8 }}>
        {line(`Subtotal · ${lines} ${lines === 1 ? 'item' : 'items'}`, money(totals.subtotal))}
        {show && totals.discAmt > 0 && line('Discount', `−${money(totals.discAmt)}`)}
        {show && totals.taxAmt > 0 && line('Tax', money(totals.taxAmt))}
        {show && totals.other > 0 && line('Other charges', money(totals.other))}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, borderTop: `1px solid ${T.bd2}`, paddingTop: 8 }}>
          <span style={{ ...secTitle, fontSize: 15 }}>Grand total</span>
          <span style={{ fontFamily: T.mono, fontSize: 19, fontWeight: 600, color: T.tx }}>{money(totals.grand)}</span>
        </div>
      </section>
    </>
  );
}
