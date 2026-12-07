// The quantity boxes of a QC receipt or a Ready stock lot. A design with
// sizes gets one small box for each size plus "No size" (a dupatta, a free
// size piece); a semi-stitched or unstitched design gets a single box.
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import type { SizeDraft } from './flowSizes';

export default function SizeQty({ sizes, unit, value, onChange, onEnter, noFree }: {
  sizes: string[];
  unit: string;
  value: SizeDraft;
  onChange: (v: SizeDraft) => void;
  onEnter?: () => void;
  /** Leave out the "No size" box (a size plan has none). */
  noFree?: boolean;
}) {
  const box = (key: string, label: string) => (
    <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 10, color: T.tx3, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
      <input inputMode="decimal" aria-label={`How many — ${label}`} value={value[key] ?? ''} placeholder="0"
        onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') onEnter?.(); }} onChange={e => onChange({ ...value, [key]: e.target.value })}
        style={{ ...S.fInput, fontFamily: T.mono, minWidth: 0, padding: '8px 4px', textAlign: 'center' }} />
    </label>
  );
  if (!sizes.length) return <div style={{ display: 'grid', gridTemplateColumns: '96px', gap: 6 }}>{box('', `How many (${unit})`)}</div>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(52px, 1fr))', gap: 6 }}>{sizes.map(s => box(s, s))}{!noFree && box('', 'No size')}</div>;
}
