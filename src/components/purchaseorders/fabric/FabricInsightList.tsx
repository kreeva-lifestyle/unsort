// "What to act on": the insights as cards, savings first. A status dot and a
// word mark the kind (never colour alone); a card about one fabric or one
// supplier opens its sheet.
import { useState } from 'react';
import { T, S } from '../../../lib/theme';
import { TileLabel, TileHint, tileCard } from '../../ui/StatTile';
import type { Insight, Tone } from './fabricInsights';

const TONE: Record<Tone, { label: string; color: string }> = {
  save: { label: 'Save money', color: T.gr }, rise: { label: 'Price up', color: T.re }, risk: { label: 'Risk', color: T.yl },
  supplier: { label: 'Supplier', color: T.or }, focus: { label: 'Focus', color: T.ac2 }, data: { label: 'Fix data', color: T.tx3 },
};
const FIRST = 6;

export default function FabricInsightList({ items, onFabric, onSupplier }: { items: Insight[]; onFabric: (k: string) => void; onSupplier: (k: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div style={tileCard}>
      <TileLabel>What to act on</TileLabel>
      <TileHint gap={4}>Worked out from your orders: savings first, then rising prices, risks and data to fix. Tap a card to see the numbers</TileHint>
      {items.length === 0 && <div style={{ fontSize: 12, color: T.tx3, padding: '10px 0' }}>Nothing stands out in these months.</div>}
      {(all ? items : items.slice(0, FIRST)).map(i => {
        const open = i.fabric ? () => onFabric(i.fabric!) : i.supplier ? () => onSupplier(i.supplier!) : undefined;
        const Tag: 'button' | 'div' = open ? 'button' : 'div', tone = TONE[i.tone];
        return (
          <Tag key={i.id} type={open ? 'button' : undefined} onClick={open} className={open ? 'fab-card' : undefined}
            style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 8, padding: '10px 12px', borderRadius: 10, border: `1px solid ${T.bd}`,
              background: T.glass1, color: T.tx, fontFamily: T.sans, cursor: open ? 'pointer' : 'default' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 600, color: T.tx2, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: tone.color }} />{tone.label}
            </span>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 600, marginTop: 4, lineHeight: 1.35 }}>{i.title}</span>
            <span style={{ display: 'block', fontSize: 12, color: T.tx2, marginTop: 3, lineHeight: 1.45 }}>{i.detail}</span>
            {i.action && <span style={{ display: 'block', fontSize: 12, color: T.tx, marginTop: 5, lineHeight: 1.45 }}>→ {i.action}</span>}
          </Tag>
        );
      })}
      {items.length > FIRST && (
        <button type="button" className="touch44" onClick={() => setAll(v => !v)} style={{ ...S.btnGhost, marginTop: 10 }}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}
