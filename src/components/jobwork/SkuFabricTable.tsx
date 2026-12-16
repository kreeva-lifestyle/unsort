// Embroidery: the design's newest fabric PO lines as a table above "Material
// given" (owner, 16 Dec 2026: "show recent PO's of fabric in table form only
// for that SKU. Make it smart"). A tap on a row adds that fabric to the
// material list, tied to its PO line: one row for each TP entered when the
// fabric was received ("if TP's are added split accordingly in jobwork"), or
// one row with what arrived when it was received as one lot. A TP another
// open job already lists is shown with that job and is not offered; one
// already in this form is not added twice (the server refuses both too).
// A line nothing has arrived on yet is shown but cannot be added: a tap says
// the PO is not received (owner, 16 Dec 2026).
import { useState } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { itemLabel } from '../purchaseorders/poItemLabel';
import { unitOf } from '../purchaseorders/poStats';
import { qty, shortDate } from './jobworkModel';
import { useFabricLines, type FabricLine } from './jobworkEmbroidery';
import type { MaterialDraft } from './jobworkApi';

const SHOW = 5;
const th: React.CSSProperties = { ...S.thStyle, padding: '8px 10px' };
const td: React.CSSProperties = { padding: '8px 10px', fontSize: 12, color: T.tx2, verticalAlign: 'top', borderTop: `1px solid ${T.bd}` };
const sub: React.CSSProperties = { fontSize: 11, color: T.tx3, marginTop: 2 };
const chip: React.CSSProperties = { fontFamily: T.mono, fontSize: 11, padding: '1px 6px', borderRadius: 999, border: `1px solid ${T.bd2}`, whiteSpace: 'nowrap' };
const matUnit = (u: string | null) => (unitOf(u) === 'pcs' ? 'Pcs' : 'Meter');

export default function SkuFabricTable({ sku, mats, onMats }: { sku: string; mats: MaterialDraft[]; onMats: (m: MaterialDraft[]) => void }) {
  const lines = useFabricLines(sku, true);
  const [all, setAll] = useState(false);
  // The line tapped that has not arrived yet: its message shows under the table.
  const [waiting, setWaiting] = useState<string | null>(null);
  if (!lines) return null;
  if (!lines.length) return <div style={{ fontSize: 11, color: T.tx3, marginBottom: 8 }}>No fabric PO for {sku.trim().toUpperCase()} yet — type the material below.</div>;
  const inForm = (l: FabricLine, tp?: { receipt_id: string; tp_no: number }) =>
    mats.some(m => m.link?.item === l.po_item_id && (tp ? m.link.receipt === tp.receipt_id && m.link.tp === tp.tp_no : !m.link.receipt));
  // What a tap would add: the TPs nobody has yet, and what arrived without TPs that no job lists yet (one row).
  const free = (l: FabricLine) => l.tps.filter(t => !t.jw && !inForm(l, t));
  const loose = (l: FabricLine) => l.rest > 0 && !inForm(l);
  const done = (l: FabricLine) => !free(l).length && !loose(l);
  const allGiven = (l: FabricLine) => l.tps.every(t => t.jw) && l.rest <= 0;
  // Quantities as stored (TPs keep 3 decimals): rounding each to 2 would drift from the PO's total.
  const exact = (v: number) => String(Math.round(v * 1000) / 1000);
  const add = (l: FabricLine) => {
    if (l.received_qty <= 0) { setWaiting(l.po_item_id); return; }
    setWaiting(null);
    if (done(l)) return;
    const name = itemLabel(l), unit = matUnit(l.unit), from = `PO #${l.po_number}`;
    const rows: MaterialDraft[] = [
      ...free(l).map(t => ({ name, unit, per_piece: '', qty: exact(t.qty), link: { item: l.po_item_id, receipt: t.receipt_id, tp: t.tp_no, label: `${from} · TP ${t.tp_no}${t.receipt_date ? ` of ${shortDate(t.receipt_date)}` : ''}` } })),
      ...(loose(l) ? [{ name, unit, per_piece: '', qty: exact(l.rest), link: { item: l.po_item_id, label: l.tps.length ? `${from} · received without TPs` : from } }] : []),
    ];
    onMats([...mats.filter(m => m.name.trim()), ...rows]);
  };
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: T.tx3, marginBottom: 6 }}>Fabric POs for <b style={{ color: T.tx2 }}>{sku.trim().toUpperCase()}</b> — tap one to add it below (a row for each TP)</div>
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: T.rLg, overflow: 'hidden', background: T.glass1 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead><tr><th style={{ ...th, width: 74 }}>PO</th><th style={th}>Fabric</th><th style={{ ...th, width: 96, textAlign: 'right' }}>Arrived</th></tr></thead>
          <tbody>
            {(all ? lines : lines.slice(0, SHOW)).map(l => {
              const u = unitOf(l.unit), none = l.received_qty <= 0, on = !none && done(l), left = free(l);
              return (
                <tr key={l.po_item_id} role="button" tabIndex={0} aria-pressed={on} aria-label={none ? `${itemLabel(l)} from PO ${l.po_number}: not received yet` : `${on ? 'Added' : 'Add'} ${itemLabel(l)} from PO ${l.po_number}`}
                  onClick={() => add(l)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(l); } }}
                  style={{ cursor: on || none ? 'default' : 'pointer', background: on ? T.ac3 : undefined, opacity: none ? 0.6 : 1, height: 44 }}>
                  <td style={{ ...td, fontFamily: T.mono, color: T.tx }}>#{l.po_number}<div style={{ ...sub, fontFamily: T.sans }}>{shortDate(l.po_date)}</div></td>
                  <td style={{ ...td, color: T.tx, overflow: 'hidden' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLabel(l)}</div>
                    <div style={{ ...sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[l.component && `for ${l.component}`, l.vendor_name].filter(Boolean).join(' · ')}</div>
                    {l.tps.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                        {l.tps.map(t => {
                          const taken = !!t.jw, here = inForm(l, t);
                          return <span key={`${t.receipt_id}-${t.tp_no}`} title={taken ? `On JW #${t.jw}` : here ? 'In this job' : `TP ${t.tp_no}`}
                            style={{ ...chip, color: taken ? T.tx3 : here ? T.gr : T.tx2 }}>{taken ? <><s>{qty(t.qty)}</s> JW #{t.jw}</> : qty(t.qty)}</span>;
                        })}
                      </div>
                    )}
                    {l.jobs.length > 0 && <div style={{ ...sub, color: T.yl }}>Already on {l.jobs.map(j => `JW #${j}`).join(', ')}</div>}
                  </td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: T.mono }}>
                    {on ? <span style={{ color: T.gr, fontFamily: T.sans, fontWeight: 600 }}>{allGiven(l) ? 'All given' : '✓ Added'}</span>
                      : <><span style={{ color: none ? T.yl : T.tx }}>{none ? 'none yet' : `${qty(l.received_qty)} ${u}`}</span>
                        <div style={sub}>{l.tps.length ? `${left.length} of ${l.tps.length} TPs free${l.rest > 0 ? ` + ${qty(l.rest)} ${u}` : ''}` : l.rest < l.received_qty ? `${qty(l.rest)} ${u} free` : `of ${qty(l.quantity)} ${u}`}</div></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {waiting && (() => { const l = lines.find(x => x.po_item_id === waiting); return l ? (
        <div role="status" style={{ marginTop: 6, padding: '8px 10px', borderRadius: 6, fontSize: 11, lineHeight: 1.5, color: T.yl, background: alpha(T.yl, 0.08), border: `1px solid ${alpha(T.yl, 0.25)}` }}>
          PO #{l.po_number} not received yet — {itemLabel(l)} has not arrived, so it cannot be given out. Receive it on the purchase order first.
        </div>
      ) : null; })()}
      {lines.length > SHOW && !all && <button type="button" className="touch44" onClick={() => setAll(true)} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, marginTop: 6 }}>{lines.length - SHOW} more</button>}
    </div>
  );
}
