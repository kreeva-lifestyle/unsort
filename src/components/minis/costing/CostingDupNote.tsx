// Under the SKU box: another sheet already has this SKU (costingDupes). Says so
// at once, with one tap to open that sheet instead.
import { T, S, alpha } from '../../../lib/theme';
import { dupMessage } from './costingDupes';

export default function CostingDupNote({ taken, onOpen }: { taken: { sku: string } | null; onOpen?: () => void }) {
  if (!taken) return null;
  return (
    <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8, background: alpha(T.re, 0.08), border: `1px solid ${alpha(T.re, 0.2)}`, borderRadius: 6, padding: '6px 10px', fontSize: 12, color: T.re }}>
      <span style={{ flex: '1 1 180px', minWidth: 0 }}>{dupMessage(taken.sku)}.</span>
      {onOpen && <button type="button" className="touch44" onClick={onOpen} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, flexShrink: 0 }}>Open {taken.sku}</button>}
    </div>
  );
}
