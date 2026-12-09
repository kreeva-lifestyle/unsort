// The lines of a linked purchase order, one per row (owner, 9 Dec 2026: "it
// shows link PO but it doesn't show the component name and the fabric name.
// It should be line by line"): what the fabric is for (the design's
// component), the fabric with the vendor's code, and how much of it has
// arrived. A line bought for another design says which.
import { T } from '../../lib/theme';
import { skuKey } from './skuFinds';
import { flowUnit } from './flowModel';
import type { LinkLine } from './flowData';

const num = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function LinkLines({ lines, sku }: {
  lines: LinkLine[];
  /** The pipeline's design: a line for it (or one of its sizes) does not repeat the code. */
  sku: string | null;
}) {
  const own = skuKey(sku);
  return (
    <div role="list" aria-label="Lines of this order" style={{ display: 'flex', flexDirection: 'column', margin: '4px 0 2px', borderTop: `1px solid ${T.bd}`, maxHeight: 280, overflowY: 'auto' }}>
      {lines.map((l, i) => {
        const k = skuKey(l.sku);
        const other = k && k !== own && !(own && k.startsWith(`${own}-`)) ? k : '';
        const fabric = [l.component ? l.name : '', l.code, other].filter(Boolean).join(' · ');
        return (
          <div key={i} role="listitem" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: `1px solid ${T.bd}` }}>
            <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: T.tx, overflowWrap: 'anywhere' }}>{l.component || l.name}</span>
              {fabric && <span style={{ fontSize: 11, color: T.tx2, overflowWrap: 'anywhere' }}>{fabric}</span>}
            </span>
            <span style={{ fontFamily: T.mono, fontSize: 11, color: T.tx2, textAlign: 'right', flexShrink: 0 }}>
              {num(l.got)} / {num(l.qty)}{l.unit ? ` ${flowUnit(l.unit)}` : ''}
              {l.cancelled && <span style={{ display: 'block', fontFamily: T.sans, color: T.tx3 }}>rest cancelled</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
