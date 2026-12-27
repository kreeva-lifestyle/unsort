// The last price under a PO line (poLastRate). On the order form: what this
// vendor was paid for this fabric on its latest order, offered for one tap
// and never filled in by itself (owner, 9 Dec 2026). In the order's pop-up:
// the same price as a note on a line whose own rate is empty or different,
// so a suggestion that was not taken is still seen there.
// On a material order the price is the design's (scope "design", owner, 27
// Dec 2026): what that SKU's item cost on its latest material order, from
// any vendor, so the vendor it came from is named too.
import { useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import { unitOf } from './poStats';
import { shortDate } from './POHeaderInfo';
import { rateGap, type LastRate } from './poLastRate';

const note: React.CSSProperties = { fontSize: 11, color: T.tx3, lineHeight: 1.45 };
const chip: React.CSSProperties = { ...S.btnGhost, ...S.btnSm, minHeight: 30, padding: '4px 12px', fontSize: 11, borderRadius: 999, flexShrink: 0, whiteSpace: 'nowrap' };
const rupees = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const price = (h: LastRate) => `${rupees(h.rate)}/${unitOf(h.unit)}`;
const from = (h: LastRate) => [`PO #${h.po_number}`, shortDate(h.po_date), h.vendor_name].filter(Boolean).join(' · ');
/** "vendor": this vendor's price for the fabric (fabric orders). "design": the SKU's price for the item, any vendor (material orders). */
type Scope = 'vendor' | 'design';
const apart = (g: { diff: number; pct: number }) => `${rupees(Math.abs(g.diff))} ${g.diff > 0 ? 'more' : 'less'} (${g.pct.toFixed(g.pct < 10 ? 1 : 0)}%)`;
/** A rate 10% or more away from the last price is pointed out in yellow, as on the receive sheet's graph. */
const tone = (g: { pct: number }) => (g.pct >= 10 ? T.yl : T.tx2);

/** On the order form, under a line's rate box. */
export function LastRateOffer({ hit, rate, onUse, scope = 'vendor' }: {
  hit: LastRate | null;
  /** What the rate box holds now. */
  rate: string;
  onUse: (h: LastRate) => void;
  scope?: Scope;
}) {
  // A button that has just appeared takes no tap for a moment: it pushes what is below it down, and a finger already
  // on its way to something else must not pick a rate instead (the rule POSkuHistory follows for its own buttons).
  const shownFor = hit ? `${hit.po_number}|${hit.rate}` : '';
  const [armedFor, setArmedFor] = useState('');
  useEffect(() => {
    if (!shownFor) return;
    const t = window.setTimeout(() => setArmedFor(shownFor), 500);
    return () => { window.clearTimeout(t); setArmedFor(''); };
  }, [shownFor]);
  if (!hit) return null;
  const gap = rateGap(rate.trim() === '' ? null : Number(rate), hit.rate);
  const whose = scope === 'design' ? 'the last price for this SKU' : "this vendor's last price";
  if (gap?.diff === 0) return <div style={{ ...note, marginTop: 6 }}>Same as {whose} · {from(hit)}</div>;
  const armed = armedFor === shownFor;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
      <div style={{ ...note, flex: 1, minWidth: 0 }}>
        {scope === 'design' ? 'Last price for this SKU' : "This vendor's last price"}: <b style={{ fontFamily: T.mono, fontWeight: 600, color: T.tx2 }}>{price(hit)}</b> · {from(hit)}
        {gap && <span style={{ color: tone(gap) }}> · typed is {apart(gap)}</span>}
      </div>
      <button type="button" className="touch44" onClick={() => onUse(hit)} aria-label={`Use the last price ${price(hit)}`}
        style={{ ...chip, transition: 'opacity .2s', ...(armed ? {} : { opacity: 0.55, pointerEvents: 'none' }) }}>Use {rupees(hit.rate)}</button>
    </div>
  );
}

/** In the order's pop-up, under a line: shown only when the last price was not taken (no rate, or another rate). */
export function LastRateNote({ hit, rate }: { hit: LastRate | null; rate: number | null | undefined }) {
  if (!hit) return null;
  const gap = rateGap(rate, hit.rate);
  if (gap?.diff === 0) return null;
  return (
    <div style={{ ...note, marginTop: 3 }}>
      Last price <span style={{ fontFamily: T.mono, color: T.tx2 }}>{price(hit)}</span> · {from(hit)}
      {gap ? <span style={{ color: tone(gap) }}> · this order is {apart(gap)}</span> : <span style={{ color: T.yl }}> · this order has no rate</span>}
    </div>
  );
}
