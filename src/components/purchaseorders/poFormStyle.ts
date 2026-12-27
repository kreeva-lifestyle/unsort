// The look of the PO form (owner, 27 Dec 2026: the phone design on the "PO
// form redesign" canvas, built "carefully, without missing any function").
// Shared by its parts: the cards, the labels, the selected state of a choice
// and the red marks on what a save refused. Presentation only.
import type { CSSProperties } from 'react';
import { T, S, alpha } from '../../lib/theme';

/** One section of the form (vendor, order, an item, charges, totals). */
export const card: CSSProperties = { border: `1px solid ${T.bd2}`, background: T.glass1, borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 };
export const secTitle: CSSProperties = { margin: 0, fontFamily: T.sora, fontSize: 14, fontWeight: 700, color: T.tx };
/** A field's label: the app's label recipe, one step brighter so it reads on a phone in daylight. */
export const lbl: CSSProperties = { ...S.fLabel, color: T.tx2 };
export const lblBad: CSSProperties = { ...lbl, color: T.re };
/** A box a save refused: red edge, faint red fill. */
export const bad: CSSProperties = { borderColor: alpha(T.re, 0.7), background: alpha(T.re, 0.06) };
export const badText: CSSProperties = { fontSize: 12, lineHeight: 1.35, color: T.re, margin: '4px 0 0' };
export const meta: CSSProperties = { fontSize: 12, lineHeight: 1.4, color: T.tx2 };
/** The number in the corner of an item card. */
export const badge: CSSProperties = { minWidth: 24, height: 24, borderRadius: 8, background: T.glass2, border: `1px solid ${T.bd2}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.mono, fontSize: 12, color: T.tx2, flexShrink: 0 };

/** One button of a choice (Fabric / Material, ₹ / %): the picked one is filled. */
export const seg = (on: boolean, locked = false): CSSProperties => ({
  minHeight: 44, borderRadius: T.rLg, border: `1px solid ${on ? T.ac : T.bd2}`, background: on ? T.ac3 : 'transparent',
  color: on ? T.tx : T.tx2, fontFamily: T.sans, fontSize: 14, fontWeight: on ? 600 : 500, padding: '0 12px',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.6 : 1, transition: T.transition,
});

/** A full-width row that opens a part of the form ("Discount, tax, other charges", "Notes"). */
export const openRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', minHeight: 52, padding: 0, border: 'none', background: 'none', color: T.tx, fontFamily: T.sans, fontSize: 14, fontWeight: 500, cursor: 'pointer', textAlign: 'left' };
export const openWord: CSSProperties = { color: T.ac2, fontWeight: 600, fontSize: 13, flexShrink: 0 };

export const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
/** A round outlined button beside a card's content ("Change", "Edit"), as on the phone design. */
export const chip: CSSProperties = { minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${alpha(T.tx, 0.16)}`, background: 'transparent', color: T.tx, fontFamily: T.sans, fontSize: 14, fontWeight: 500, cursor: 'pointer', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
