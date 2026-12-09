// The pipeline's size plan on its panel: one number box for each of the
// design's sizes, as on the new-pipeline form (owner, 9 Dec 2026, "smart
// map": nothing typed that the system then has to guess at). It is kept on
// the pipeline as "S 6 · M 9 · L 10" and saved when the boxes are left; the
// pieces become their total, as on that form.
import { useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import SizeQty from './SizeQty';
import { fmtSplit, parseSplit, sizeLots, type SizeDraft } from './flowSizes';

const note: React.CSSProperties = { fontSize: 11, lineHeight: 1.5, marginTop: 4 };

export default function SizePlan({ sizes, label, text, pieces, onSave }: {
  /** The design's sizes, in the sheet's order. */
  sizes: string[];
  /** "Stitched · S, M, L". */
  label: string;
  /** The plan as kept on the pipeline. */
  text: string | null;
  pieces: number | null;
  /** The plan, and what it adds up to (0 when every box is empty). */
  onSave: (text: string | null, total: number) => void;
}) {
  const stored = (): SizeDraft => Object.fromEntries(parseSplit(text, sizes).map(l => [l.size ?? '', String(l.qty)]));
  const [plan, setPlan] = useState<SizeDraft>(stored);
  useEffect(() => { setPlan(stored()); }, [text, sizes.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = fmtSplit(plan, sizes), was = fmtSplit(stored(), sizes);
  const total = Math.round(sizeLots(plan).reduce((t, l) => t + l.qty, 0) * 1000) / 1000;
  return (
    <div onBlur={() => { if (now !== was) onSave(now || null, Math.round(total)); }}>
      <span style={S.fLabel}>How many of each size</span>
      <SizeQty sizes={sizes} unit="pcs" value={plan} onChange={setPlan} noFree />
      <div style={{ ...note, color: T.tx3 }}>{label}{total > 0 ? ` · adds up to ${total}` : ''}</div>
      {total > 0 && pieces != null && total !== pieces && <div style={{ ...note, color: T.yl }}>The sizes add up to {total}; Pieces says {pieces}.</div>}
      {!!(text || '').trim() && !was && <div style={{ ...note, color: T.yl }}>The plan typed before (“{text}”) is not in this design’s sizes. Fill the boxes to replace it.</div>}
    </div>
  );
}
