// Embroidery: the design's newest fabric PO lines as a table above "Material
// given" (owner, 16 Dec 2026: "show recent PO's of fabric in table form only
// for that SKU. Make it smart"). A tap on a row adds that fabric as a
// material row — its name and code, its unit, and what arrived on that line
// (left blank when nothing has arrived yet). A fabric already in the list is
// marked and not added twice. Rows are not tied to the PO: what goes out is
// still entered with Send out, as for any material.
import { useState } from 'react';
import { T, S } from '../../lib/theme';
import { itemLabel } from '../purchaseorders/poItemLabel';
import { unitOf } from '../purchaseorders/poStats';
import { qty, shortDate } from './jobworkModel';
import { useFabricLines, type FabricLine } from './jobworkEmbroidery';
import type { MaterialDraft } from './jobworkApi';

const SHOW = 5;
const th: React.CSSProperties = { ...S.thStyle, padding: '8px 10px' };
const td: React.CSSProperties = { padding: '8px 10px', fontSize: 12, color: T.tx2, verticalAlign: 'top', borderTop: `1px solid ${T.bd}` };
const sub: React.CSSProperties = { fontSize: 11, color: T.tx3, marginTop: 2 };
const matUnit = (u: string | null) => (unitOf(u) === 'pcs' ? 'Pcs' : 'Meter');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function SkuFabricTable({ sku, mats, onMats }: { sku: string; mats: MaterialDraft[]; onMats: (m: MaterialDraft[]) => void }) {
  const lines = useFabricLines(sku, true);
  const [all, setAll] = useState(false);
  if (!lines) return null;
  if (!lines.length) return <div style={{ fontSize: 11, color: T.tx3, marginBottom: 8 }}>No fabric PO for {sku.trim().toUpperCase()} yet — type the material below.</div>;
  const added = (l: FabricLine) => mats.some(m => same(m.name, itemLabel(l)));
  const add = (l: FabricLine) => {
    if (added(l)) return;
    onMats([...mats.filter(m => m.name.trim()), { name: itemLabel(l), unit: matUnit(l.unit), per_piece: '', qty: l.received_qty > 0 ? qty(l.received_qty) : '' }]);
  };
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: T.tx3, marginBottom: 6 }}>Fabric POs for <b style={{ color: T.tx2 }}>{sku.trim().toUpperCase()}</b> — tap one to add it below</div>
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: T.rLg, overflow: 'hidden', background: T.glass1 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead><tr><th style={{ ...th, width: 74 }}>PO</th><th style={th}>Fabric</th><th style={{ ...th, width: 96, textAlign: 'right' }}>Arrived</th></tr></thead>
          <tbody>
            {(all ? lines : lines.slice(0, SHOW)).map(l => {
              const on = added(l), u = unitOf(l.unit), none = l.received_qty <= 0;
              return (
                <tr key={l.po_item_id} role="button" tabIndex={0} aria-pressed={on} aria-label={`${on ? 'Added' : 'Add'} ${itemLabel(l)} from PO ${l.po_number}`}
                  onClick={() => add(l)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(l); } }}
                  style={{ cursor: on ? 'default' : 'pointer', background: on ? T.ac3 : undefined, height: 44 }}>
                  <td style={{ ...td, fontFamily: T.mono, color: T.tx }}>#{l.po_number}<div style={{ ...sub, fontFamily: T.sans }}>{shortDate(l.po_date)}</div></td>
                  <td style={{ ...td, color: T.tx, overflow: 'hidden' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLabel(l)}</div>
                    <div style={{ ...sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[l.component && `for ${l.component}`, l.vendor_name].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: T.mono }}>
                    {on ? <span style={{ color: T.gr, fontFamily: T.sans, fontWeight: 600 }}>✓ Added</span>
                      : <><span style={{ color: none ? T.yl : T.tx }}>{none ? 'none yet' : `${qty(l.received_qty)} ${u}`}</span><div style={sub}>of {qty(l.quantity)} {u}</div></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lines.length > SHOW && !all && <button type="button" className="touch44" onClick={() => setAll(true)} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, marginTop: 6 }}>{lines.length - SHOW} more</button>}
    </div>
  );
}
