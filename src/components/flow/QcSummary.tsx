// What QC has in hand, read off the receipts: whole sets against the plan,
// each component with what is short, the pieces lying loose without a
// partner, what each tailor has given, and the receipts themselves (newest
// first, × removes a wrong one).
import { T, S } from '../../lib/theme';
import { fmtDate } from './flowStock';
import type { QcStats } from './flowQc';
import type { FlowQcReceipt } from '../../types/flow';

const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: `1px solid ${T.bd}`, fontSize: 12 };
const dot = (c: string) => <span style={{ width: 8, height: 8, borderRadius: 4, background: c, flexShrink: 0 }} />;

export default function QcSummary({ stats, rows, names, planned, unit, onRemove }: {
  stats: QcStats;
  rows: FlowQcReceipt[];
  /** id → name of whoever entered each receipt. */
  names: Record<string, string>;
  planned: number;
  unit: string;
  onRemove: (r: FlowQcReceipt) => void;
}) {
  const loose = [...stats.lines, ...stats.extra].filter(l => l.loose > 0);
  return (
    <>
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ ...row, background: T.glass2 }}>
          <span style={{ fontSize: 11, color: T.tx3, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Whole sets</span>
          <span style={{ fontFamily: T.mono, fontWeight: 700, color: T.tx }}>{n(stats.sets)}{planned ? ` of ${n(planned)}` : ''}</span>
        </div>
        {stats.setSizes && <div style={{ padding: '6px 10px', borderBottom: `1px solid ${T.bd}`, fontSize: 11, color: T.tx2 }}><span style={{ color: T.tx3 }}>Sets by size </span>{stats.setSizes}</div>}
        {stats.lines.map(l => (
          <div key={l.name} style={{ ...row, flexWrap: 'wrap', rowGap: 2 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, color: T.tx2 }}>{dot(l.short > 0 ? T.yl : T.gr)}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span></span>
            <span style={{ whiteSpace: 'nowrap' }}><span style={{ fontFamily: T.mono, color: T.tx }}>{n(l.got)}</span><span style={{ fontSize: 11, color: l.short > 0 ? T.yl : T.gr }}> · {l.short > 0 ? `${n(l.short)} short` : 'all in'}</span></span>
            {(l.sizes || l.unsized > 0) && <span style={{ flex: '1 0 100%', fontSize: 11, color: T.tx3, paddingLeft: 14 }}>{l.sizes}{l.unsized > 0 && <span style={{ color: T.yl }}>{l.sizes ? ' · ' : ''}{n(l.unsized)} entered without a size — not counted</span>}</span>}
          </div>
        ))}
        {stats.extra.map(l => (
          <div key={l.name} style={row}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: T.tx3 }}>{dot(T.tx3)}{l.name}</span>
            <span style={{ fontSize: 11, color: T.tx3 }}><span style={{ fontFamily: T.mono }}>{n(l.got)}</span> · not part of the set</span>
          </div>
        ))}
        {loose.length > 0 && <div style={{ padding: '8px 10px', fontSize: 11, color: T.tx2, lineHeight: 1.5 }}>
          <span style={{ color: T.yl, fontWeight: 600 }}>Loose, waiting for a partner: </span>{loose.map(l => `${l.name} ${n(l.loose)}`).join(' · ')}
        </div>}
      </div>
      {stats.givers.length > 0 && <div>
        <span style={S.fLabel}>Who gave what</span>
        {stats.givers.map(g => (
          <div key={g.name} style={{ fontSize: 11, color: T.tx2, padding: '4px 0', lineHeight: 1.5 }}>
            <span style={{ color: T.tx, fontWeight: 600 }}>{g.name}</span> — {g.parts.map(p => `${p.name} ${n(p.qty)}`).join(' · ')}
          </div>
        ))}
      </div>}
      <div>
        <span style={S.fLabel}>Receipts</span>
        <div style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden', maxHeight: 260, overflowY: 'auto' }}>
          {[...rows].reverse().map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px 6px 10px', borderBottom: `1px solid ${T.bd}` }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 12, color: T.tx }}><span style={{ fontFamily: T.mono, fontWeight: 600 }}>{n(Number(r.qty))} {unit}</span> {r.component}{r.size ? ` ${r.size}` : ''}{r.giver ? ` · from ${r.giver}` : ''}</span>
                <span style={{ fontSize: 11, color: T.tx3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[fmtDate(r.entry_date), r.note, r.entered_by ? `entered by ${r.entered_by}` : r.created_by && names[r.created_by] ? `entered by ${names[r.created_by]}` : ''].filter(Boolean).join(' · ')}</span>
              </span>
              <button type="button" onClick={() => onRemove(r)} aria-label={`Remove the receipt of ${n(Number(r.qty))} ${r.component}`} style={{ ...S.btnGhost, minWidth: 36, minHeight: 36, padding: 0, fontSize: 16, lineHeight: 1, border: 'none' }}>&#215;</button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
