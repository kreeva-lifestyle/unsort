// The category box once the master sheet decides it (owner, 21 Dec 2026:
// "dont allow to change if it matches with master sheet"): the value on a
// green tint, like the master selling price, with no dropdown to open.
import { T, S, alpha } from '../../../lib/theme';

export default function LockedCategory({ value, height }: { value: string; height?: number }) {
  return (
    <div title="Category from the master sheet — change it there"
      style={{ ...S.fInput, ...(height ? { height } : {}), display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: T.gr, fontWeight: 600, background: alpha(T.gr, 0.06), border: `1px solid ${alpha(T.gr, 0.3)}`, cursor: 'default' }}>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</span>
      <span style={{ fontSize: 10, fontWeight: 500, color: T.tx3, flexShrink: 0 }}>master sheet</span>
    </div>
  );
}
