// One whole split into parts, read beside its figures: a thin segmented bar
// (no text on it) over a row per part — swatch, name, a quiet note, meters
// and share. A row with onPick is a button (opens that supplier or fabric).
import { T } from '../../../lib/theme';
import { Swatch } from './StackCols';
import { meters, pct } from './fabricFormat';

export interface SharePart { key: string; label: string; value: number; color: string; note?: string }

export default function ShareBar({ parts, onPick }: { parts: SharePart[]; onPick?: (key: string) => void }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div>
      <div aria-hidden style={{ display: 'flex', gap: 2, height: 8 }}>
        {parts.filter(p => p.value > 0).map((p, i, all) => (
          <span key={p.key} style={{ flex: `${p.value} 1 0`, minWidth: 3, background: p.color,
            borderRadius: all.length === 1 ? 999 : i === 0 ? '999px 0 0 999px' : i === all.length - 1 ? '0 999px 999px 0' : 0 }} />
        ))}
      </div>
      <div style={{ marginTop: 6 }}>
        {parts.map(p => {
          const Tag: 'button' | 'div' = onPick ? 'button' : 'div';
          return (
            <Tag key={p.key} type={Tag === 'button' ? 'button' : undefined} onClick={onPick ? () => onPick(p.key) : undefined}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '4px 0', background: 'none', border: 'none', borderTop: `1px solid ${T.bd}`,
                textAlign: 'left', cursor: onPick ? 'pointer' : 'default', fontFamily: T.sans, color: T.tx2, fontSize: 12 }}>
              <Swatch color={p.color} />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.label}</span>
                {p.note && <span style={{ fontSize: 11, color: T.tx3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.note}</span>}
              </span>
              <span style={{ fontFamily: T.mono, color: T.tx }}>{meters(p.value)}</span>
              <span style={{ fontFamily: T.mono, color: T.tx3, width: 40, textAlign: 'right' }}>{pct(p.value, total)}%</span>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
