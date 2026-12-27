// The rate beside "arrived now" on the two receive sheets (owner, 2 Dec 2026:
// "while receiving show or edit rate option so a user can check or if empty
// user can enter rate"). Orders are often raised before the price is known —
// the rate first shows up on the vendor's challan. The box comes filled with
// the order's rate, so it can be checked against the challan. A line without
// a rate takes one from anyone who may receive; a rate the order already
// carries is plain text for everyone except an admin or manager, who can
// correct it (receive_po_items holds the same rule and writes the change to
// the order's history). Nothing is sent unless the number changed.
// Since 27 Dec 2026 a line that receives anything must carry a rate (owner:
// "Make compulsory to enter rate while receiving any PO"): its box is marked
// as soon as a quantity is typed, and receive_po_items refuses it too.
import { T, S, alpha } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { fmtQty, unitOf } from './poStats';
import type { RatePoint } from './poRateHistory';

type Rate = number | null | undefined;
const MAX = 99999999.99;
const typedNo = (s: string | undefined) => ((s ?? '').trim() === '' ? null : Number(s));
const round2 = (v: number) => Math.round(v * 100) / 100;
const rupees = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
/** A line's rate as its box shows it ('' = the order has none). */
export const rateText = (current: Rate): string => (current == null ? '' : String(Number(current)));
export const sameRate = (a: Rate, b: Rate): boolean => (a == null ? null : Number(a)) === (b == null ? null : Number(b));

/** The rate to send for a line: the typed number when it differs from the order's (a line without a rate: only
 *  above 0), else nothing — the server then leaves the rate alone. */
export function rateChange(typed: string | undefined, current: Rate): number | undefined {
  const v = typedNo(typed);
  if (v == null || !Number.isFinite(v) || v < 0 || v > MAX) return undefined;
  const r = round2(v);
  if (current == null) return r > 0 ? r : undefined;
  return r === round2(Number(current)) ? undefined : r;
}
/** A line receiving `qty` with no rate above 0 on the order and none typed: it cannot be received. */
export const needsRate = (qty: number, typed: string | undefined, current: Rate): boolean =>
  qty > 0 && !(Number(current ?? 0) > 0) && !((rateChange(typed, current) ?? 0) > 0);
export const NEEDS_RATE = 'enter its rate to receive it';

/** Why a typed rate cannot be saved ('' = fine). */
export function rateError(typed: string | undefined): string {
  const v = typedNo(typed);
  if (v == null) return '';
  if (!Number.isFinite(v)) return 'the rate must be a number';
  if (v < 0) return 'the rate cannot be negative';
  return v > MAX ? 'that rate is too large — check it' : '';
}

/** A small caption over a box, so the rate and the quantity are told apart. */
export function Cap({ text, children }: { text: string; children: React.ReactNode }) {
  return <label style={{ display: 'block' }}><span style={{ display: 'block', fontSize: 10, color: T.tx3, marginBottom: 3, textAlign: 'right', whiteSpace: 'nowrap' }}>{text}</span>{children}</label>;
}

export function RateBox({ label, unit, current, value, onChange, canManage, onEnter, missing = false }: {
  /** The line, for screen readers. */
  label: string;
  unit: string | null | undefined;
  /** The rate on the order now (null = none yet). */
  current: Rate;
  value: string;
  onChange: (v: string) => void;
  /** Admin / manager: may correct a rate the order already has. */
  canManage: boolean;
  onEnter?: () => void;
  /** Something is received on the line and it has no rate yet: the box is marked. */
  missing?: boolean;
}) {
  const cap = `Rate ₹/${unitOf(unit)}${current == null ? ' *' : ''}`;
  if (current != null && !canManage) return (
    <Cap text={cap}><span style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', height: 36, minWidth: 64, fontFamily: T.mono, fontSize: 13, color: T.tx2 }}>{rupees(Number(current))}</span></Cap>
  );
  return (
    <Cap text={cap}>
      <input value={value} onChange={e => onChange(e.target.value)} inputMode="decimal" placeholder={current == null ? 'rate' : ''} aria-label={`Rate — ${label}`} aria-invalid={missing || undefined}
        onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') onEnter?.(); }}
        // A rate the order has is never cleared from here: an emptied box goes back to it.
        onBlur={() => { if (current != null && value.trim() === '') onChange(rateText(current)); }}
        style={{ ...S.fInput, width: 84, fontFamily: T.mono, textAlign: 'right', ...(missing ? { border: `1px solid ${alpha(T.re, 0.65)}` } : {}) }} />
    </Cap>
  );
}

/** Under a line: what confirming does to the order's rate (nothing shown while it stays as it is). */
export function RateNote({ unit, quantity, current, value, needed = false }: { unit: string | null | undefined; quantity: number; current: Rate; value: string | undefined; needed?: boolean }) {
  const bad = rateError(value), to = rateChange(value, current);
  if (bad) return <div style={{ flex: '1 0 100%', fontSize: 11, color: T.re }}>{bad.charAt(0).toUpperCase() + bad.slice(1)}</div>;
  if (needed) return <div style={{ flex: '1 0 100%', fontSize: 11, color: T.re }}>Enter the rate: nothing is received without it</div>;
  if (to === undefined) return null;
  const worth = `${fmtQty(quantity)} ${unitOf(unit)} ordered = ${rupees(round2(to * quantity))}`;
  return current == null
    ? <div style={{ flex: '1 0 100%', fontSize: 11, color: T.tx3 }}>Rate {rupees(to)} will be saved on the order · {worth}</div>
    : <div style={{ flex: '1 0 100%', fontSize: 11, color: T.yl }}>Order rate {rupees(Number(current))} → {rupees(to)} · {worth}</div>;
}

/** Receive a challan, a line with no rate on its order: the newest earlier rate and a one-tap "Use ₹…" (owner, 27 Dec 2026). */
export function UseLastRate({ p, unit, typed, onUse }: { p: RatePoint | undefined; unit: string | null | undefined; typed: string | undefined; onUse: (v: string) => void }) {
  if (!p) return null;
  return (
    <div style={{ flex: '1 0 100%', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0 8px', fontSize: 11, color: T.tx3 }}>
      <span>Last rate {rupees(p.rate)}/{unitOf(unit)} · PO #{p.po_number} · {p.same_vendor ? 'this vendor' : p.vendor_name}</span>
      {typedNo(typed) !== p.rate && (
        <button type="button" className="touch44" onClick={() => onUse(String(p.rate))} aria-label={`Use the last rate, ${rupees(p.rate)} per ${unitOf(unit)}`}
          style={{ ...S.btnGhost, ...S.btnSm, fontSize: 11, marginLeft: 'auto' }}>Use {rupees(p.rate)}</button>
      )}
    </div>
  );
}
