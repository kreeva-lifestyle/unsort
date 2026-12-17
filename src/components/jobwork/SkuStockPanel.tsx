// Embroidery job form: the design's pieces in Inventory and its Spare Parts, part by part — what the
// pieces waiting to be completed are missing, against what is spare (owner, 17 Dec 2026: "show
// inventory details and spare part details … see whats missing and what extra we have"). Read-only.
// Sizes are shown beside the counts, so whether a spare fits stays the user's call.
import type { ReactNode } from 'react';
import { T, S } from '../../lib/theme';
import { useLookup } from './jobworkEmbroidery';
import { readStock, partLines, type PartLine, type StockPiece } from './jobworkStock';

const STATUS: { id: StockPiece['status']; label: string; color: string }[] = [
  { id: 'unsorted', label: 'Unsorted', color: T.yl }, { id: 'damaged', label: 'Damaged', color: T.re }, { id: 'completed', label: 'Completed', color: T.gr }];
const MAX_PIECES = 8;
const th: React.CSSProperties = { ...S.thStyle, padding: '8px 10px', textAlign: 'left' };
const td: React.CSSProperties = { padding: '8px 10px', fontSize: 12, color: T.tx2, verticalAlign: 'top', borderTop: `1px solid ${T.bd}` };
const small: React.CSSProperties = { fontSize: 11, color: T.tx3, marginTop: 2 };
const num: React.CSSProperties = { fontFamily: T.mono, color: T.tx, fontWeight: 600 };

/** Covered / short / extra for one part, in words and colour. */
function balance(l: PartLine): { text: string; color: string } {
  if (!l.need && !l.spare) return { text: '—', color: T.tx3 };
  if (!l.need) return { text: `+${l.spare} extra`, color: T.bl };
  if (l.spare < l.need) return { text: `${l.need - l.spare} short`, color: T.yl };
  return { text: l.spare > l.need ? `✓ covered · +${l.spare - l.need} extra` : '✓ covered', color: T.gr };
}

/** "S — missing Blouse, Dupatta" · "M — damaged piece (Stain); Lehenga damaged" */
const pieceText = (p: StockPiece) => `${p.size} — ${[p.status === 'damaged' ? `damaged piece${p.damage ? ` (${p.damage})` : ''}` : '',
  p.missing.length ? `missing ${p.missing.join(', ')}` : '', p.damaged.length ? `${p.damaged.join(', ')} damaged` : ''].filter(Boolean).join('; ') || 'nothing missing'}`;

export default function SkuStockPanel({ sku }: { sku: string }) {
  const key = sku.trim().toUpperCase();
  const stock = useLookup(sku, true, readStock);
  if (key.length < 3) return null;
  const head = (right?: ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
      <label style={{ ...S.fLabel, marginBottom: 0 }}>In stock</label>
      <span style={{ fontSize: 10, color: T.tx3 }}>{key} · Inventory and Spare Parts</span>
      {right}
    </div>
  );
  if (!stock) return <div>{head()}<div style={{ fontSize: 11, color: T.tx3 }}>Checking Inventory and Spare Parts…</div></div>;
  const lines = partLines(stock);
  const open = stock.pieces.filter(p => p.status !== 'completed');
  // Alike pieces once, with how many: "Semi-Stitched — missing Blouse ×2".
  const waiting = [...open.reduce((m, p) => m.set(pieceText(p), (m.get(pieceText(p)) ?? 0) + 1), new Map<string, number>())].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));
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
      {stock.failed && <div style={{ fontSize: 11, color: T.yl, marginBottom: 6 }}>Part of Inventory could not be read just now — what shows may be short.</div>}
      {!stock.pieces.length && !stock.spares.length ? <div style={{ fontSize: 11, color: T.tx3 }}>Nothing of {key} in Inventory or Spare Parts.</div> : (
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
          {open.length > 0 && (
            <div style={{ ...small, marginTop: 6, lineHeight: 1.6 }}>
              <span style={{ color: T.tx2 }}>Pieces waiting:</span> {waiting.slice(0, MAX_PIECES).join(' · ')}
              {waiting.length > MAX_PIECES && ` · +${waiting.length - MAX_PIECES} more`}
            </div>
          )}
        </>
      )}
    </div>
  );
}
