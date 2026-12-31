// Embroidery job form: the design's pieces in Inventory and its Spare Parts, part by part — what the
// pieces waiting to be completed are missing, against what is spare (owner, 17 Dec 2026: "show
// inventory details and spare part details … see whats missing and what extra we have"). Read-only.
// Combined only (owner, 17 Dec: "Show combine data and not individual"): totals per status and per
// part, no list of single pieces. Sizes are shown beside the counts, so whether a spare fits stays the
// user's call. The PO form shows the same panel under its items, one per design on the order (owner,
// 21 Dec 2026: "while raising new PO show inventory and spare part just like jobwork"). There it is
// `foldable` (owner, 27 Dec 2026, the phone design): one line — the counts and any part short — that
// opens the full panel on a tap. It answers the press itself (usePressToggle; owner, 31 Dec 2026: on the
// office PC a click on its arrow "does nothing").
import { useState, type ReactNode } from 'react';
import { T, S } from '../../lib/theme';
import { useLookup } from './jobworkEmbroidery';
import { readStock, partLines, type PartLine, type StockPiece, type SkuStock } from './jobworkStock';
import { usePressToggle } from '../../hooks/usePressToggle';

const STATUS: { id: StockPiece['status']; label: string; color: string }[] = [
  { id: 'unsorted', label: 'Unsorted', color: T.yl }, { id: 'damaged', label: 'Damaged', color: T.re }, { id: 'completed', label: 'Completed', color: T.gr }];
const th: React.CSSProperties = { ...S.thStyle, padding: '8px', textAlign: 'left' };
const td: React.CSSProperties = { padding: '8px', fontSize: 12, color: T.tx2, verticalAlign: 'top', borderTop: `1px solid ${T.bd}` };
const small: React.CSSProperties = { fontSize: 11, color: T.tx3, marginTop: 2 };
const num: React.CSSProperties = { fontFamily: T.mono, color: T.tx, fontWeight: 600 };

/** Covered / short / extra for one part, in words and colour. */
function balance(l: PartLine): { text: string; color: string } {
  if (!l.need && !l.spare) return { text: '—', color: T.tx3 };
  if (!l.need) return { text: `+${l.spare} extra`, color: T.bl };
  if (l.spare < l.need) return { text: `${l.need - l.spare} short`, color: T.yl };
  return { text: l.spare > l.need ? `✓ covered · +${l.spare - l.need} extra` : '✓ covered', color: T.gr };
}

export default function SkuStockPanel({ sku, foldable = false }: { sku: string; foldable?: boolean }) {
  const key = sku.trim().toUpperCase();
  const stock = useLookup(sku, true, readStock);
  const [open, setOpen] = useState(!foldable);
  if (key.length < 3) return null;
  if (foldable) return <FoldedStock k={key} stock={stock} open={open} onToggle={() => setOpen(o => !o)} />;
  const head = (right?: ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
      <label style={{ ...S.fLabel, marginBottom: 0 }}>In stock</label>
      <span style={{ fontSize: 10, color: T.tx3 }}>{key} · Inventory and Spare Parts</span>
      {right}
    </div>
  );
  if (!stock) return <div>{head()}<div style={{ fontSize: 11, color: T.tx3 }}>Checking Inventory and Spare Parts…</div></div>;
  const lines = partLines(stock);
  const counts = STATUS.map(s => ({ ...s, n: stock.pieces.filter(p => p.status === s.id).length })).filter(s => s.n > 0);
  return (
    <div>
      {head(counts.length > 0 && (
        <span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap', marginLeft: 'auto' }}>
          {counts.map(s => (
            <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: T.tx2 }}>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: s.color }} />{s.label} <b style={{ fontFamily: T.mono, color: T.tx }}>{s.n}</b>
            </span>
          ))}
        </span>
      ))}
      <StockBody k={key} stock={stock} lines={lines} />
    </div>
  );
}

/** The panel's body: a note when part of Inventory failed to read, then the part-by-part table (or "nothing"). */
function StockBody({ k, stock, lines }: { k: string; stock: SkuStock; lines: PartLine[] }) {
  return (
    <>
      {stock.failed && <div style={{ fontSize: 11, color: T.yl, marginBottom: 6 }}>Part of Inventory could not be read just now — what shows may be short.</div>}
      {!stock.pieces.length && !stock.spares.length ? <div style={{ fontSize: 11, color: T.tx3 }}>Nothing of {k} in Inventory or Spare Parts.</div> : (
        <>
          {lines.length > 0 && (
            <div style={S.tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Part</th><th style={th}>Missing</th><th style={th}>Spare</th><th style={th}>Extra / short</th></tr></thead>
                <tbody>
                  {lines.map(l => {
                    const b = balance(l);
                    return (
                      <tr key={l.part}>
                        <td style={{ ...td, color: T.tx, fontWeight: 600 }}>{l.part}</td>
                        <td style={td}>{l.need ? <><span style={num}>{l.need}</span><div style={small}>{l.needSizes}{l.damaged ? ` · ${l.damaged} damaged` : ''}</div></> : <span style={{ color: T.tx3 }}>—</span>}</td>
                        <td style={td}>{l.spare ? <><span style={num}>{l.spare}</span><div style={small}>{l.spareSizes}</div></> : <span style={{ color: T.tx3 }}>—</span>}</td>
                        <td style={{ ...td, color: b.color, fontWeight: 600, fontSize: 11 }}>{b.text}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

const chevron = (open: boolean) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, color: T.tx2, transform: open ? 'rotate(180deg)' : undefined, transition: T.transition }}><path d="M6 9l6 6 6-6" /></svg>;

/** The PO form's one line: "In stock · KEY", the counts by status and spare parts, and each part short in yellow. */
function FoldedStock({ k, stock, open, onToggle }: { k: string; stock: SkuStock | null; open: boolean; onToggle: () => void }) {
  const press = usePressToggle(onToggle);
  const lines = stock ? partLines(stock) : [];
  const counts = stock ? STATUS.map(s => ({ ...s, n: stock.pieces.filter(p => p.status === s.id).length })).filter(s => s.n > 0) : [];
  const spares = stock ? stock.spares.reduce((t, x) => t + x.qty, 0) : 0;
  const short = lines.filter(l => l.need > l.spare).map(l => `${l.part} ${l.need - l.spare} short`);
  const summary = !stock ? 'Checking Inventory and Spare Parts…' : !stock.pieces.length && !stock.spares.length ? 'Nothing in Inventory or Spare Parts'
    : [...counts.map(s => `${s.label} ${s.n}`), spares ? `Spare parts ${spares}` : ''].filter(Boolean).join(' · ');
  return (
    <div>
      <button type="button" aria-expanded={open} {...press}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 52, padding: 0, border: 'none', background: 'none', color: T.tx, fontFamily: T.sans, textAlign: 'left', cursor: 'pointer' }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>In stock · {k}</span>
          <span style={{ display: 'block', fontSize: 12, color: T.tx2, marginTop: 2, lineHeight: 1.4 }}>{summary}{short.length > 0 && <span style={{ color: T.yl }}> · {short.join(' · ')}</span>}</span>
        </span>
        {chevron(open)}
      </button>
      {open && stock && <div style={{ padding: '4px 0 10px' }}><StockBody k={k} stock={stock} lines={lines} /></div>}
    </div>
  );
}
