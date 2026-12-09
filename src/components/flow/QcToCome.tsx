// "Still to come" on a QC step: for each piece of the set, the tailors who
// were given it and how much QC still waits for from each (owner, 9 Dec 2026:
// "on each receiving QC people should know how much pcs are yet to come from
// that tailor"). The numbers come from the Stitching cards and the receipts.
import { T, S } from '../../lib/theme';
import { comeLine, type Share } from './flowQcGivers';

export default function QcToCome({ shares }: { shares: Share[] }) {
  if (!shares.length) return null;
  return (
    <div>
      <span style={S.fLabel}>Still to come from the tailors</span>
      <div role="list" style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden' }}>
        {shares.map(s => (
          <div key={`${s.name}|${s.piece}`} role="listitem" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '6px 10px', borderBottom: `1px solid ${T.bd}`, fontSize: 12 }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><span style={{ color: T.tx, fontWeight: 600 }}>{s.name}</span><span style={{ color: T.tx2 }}> · {s.piece}</span></span>
            <span style={{ fontSize: 11, color: s.left === 0 ? T.gr : s.left == null ? T.tx3 : T.yl, textAlign: 'right', flexShrink: 0, maxWidth: '62%' }}>{comeLine(s)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
