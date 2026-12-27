// "Order again" on a new PO (owner, 27 Dec 2026): once a saved vendor is
// picked and no line is typed yet, the vendor's last placed order shows here
// with its lines, and one tap copies it into the form with today's date —
// the same copy as Duplicate (poRepeat). Nothing is saved until Save. It
// disappears as soon as a line is typed, so it never overwrites work.
import { useEffect, useState } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { itemLabel } from './poItemLabel';
import { lastOrderOf, type LastOrder } from './poRepeat';
import type { FormItem } from './POItemRows';

const fmtQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const SHOWN = 3;

export default function PORepeatLast({ vendorId, vendorName, items, onRepeat }: { vendorId: string | null; vendorName: string; items: FormItem[]; onRepeat: (po: LastOrder) => void }) {
  const [last, setLast] = useState<LastOrder | null>(null);
  useEffect(() => {
    setLast(null);
    if (!vendorId) return;
    let alive = true;
    void lastOrderOf(vendorId).then(r => { if (alive && r !== 'stale') setLast(r); });
    return () => { alive = false; };
  }, [vendorId]);
  // Shown only while no line is typed: a copy never overwrites work.
  if (!last || !vendorId || items.some(it => it.item_name.trim() || it.quantity.trim() || it.sku.trim())) return null;
  const more = last.items.length - SHOWN;
  return (
    <div style={{ margin: '2px 0 14px', padding: '12px 14px', borderRadius: T.rLg, border: `1px solid ${alpha(T.ac, 0.25)}`, background: alpha(T.ac, 0.05) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: T.tx }}>Last order from {vendorName}</div>
          <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>PO #{last.po_number} · {last.po_date ? fmtDay(last.po_date) : ''} · {last.items.length} {last.items.length === 1 ? 'line' : 'lines'}</div>
        </div>
        <button type="button" onClick={() => onRepeat(last)} aria-label={`Order again: copy PO #${last.po_number}`}
          style={{ ...S.btnPrimary, minHeight: 40, whiteSpace: 'nowrap' }}>Order again</button>
      </div>
      <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 4 }}>
        {last.items.slice(0, SHOWN).map((it, i) => (
          <li key={i} style={{ display: 'flex', gap: 8, fontSize: 12, color: T.tx2, minWidth: 0 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLabel(it)}{it.sku ? <span style={{ color: T.tx3 }}> · {it.sku}</span> : null}</span>
            <span style={{ fontFamily: T.mono, whiteSpace: 'nowrap' }}>{fmtQty(Number(it.quantity))} {it.unit || ''}{it.rate != null ? <span style={{ color: T.tx3 }}> @ ₹{fmtQty(Number(it.rate))}</span> : null}</span>
          </li>
        ))}
        {more > 0 && <li style={{ fontSize: 11, color: T.tx3 }}>+ {more} more</li>}
      </ul>
    </div>
  );
}
