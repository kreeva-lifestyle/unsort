// The Fabric / Material / Jobwork label of a costing line (costingKinds.ts).
// KindTag sits on the line's row: a dot plus the word, and "auto" or "AI"
// while the app chose it. KindChoice sits in the line's sheet: three big
// buttons; a tap is the owner's own label, kept on every save and learned
// for that name on every sheet. "Let the app decide" gives it back.
import { T, S, alpha } from '../../../lib/theme';
import type { CostingSub, SubKind } from './costingModel';
import { KIND_LABEL, KINDS } from './costingKinds';

const DOT: Record<SubKind, string> = { fabric: T.vz1, material: T.vz2, jobwork: T.vz3 }; // the chart colours checked to stay apart, colour-blind eyes included

export function KindTag({ sub }: { sub: CostingSub }) {
  if (!sub.kind) return null;
  const by = sub.kindBy === 'ai' ? 'AI' : sub.kindBy === 'auto' ? 'auto' : '';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10, color: T.tx2, whiteSpace: 'nowrap' }}>
      <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: DOT[sub.kind], flexShrink: 0 }} />
      {KIND_LABEL[sub.kind]}{by && <span style={{ color: T.tx3 }}>· {by}</span>}
    </span>
  );
}

export function KindChoice({ sub, onChange }: { sub: CostingSub; onChange: (next: CostingSub) => void }) {
  const mine = sub.kindBy === 'user';
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={S.fLabel}>This line is</label>
      <div role="radiogroup" aria-label="This line is" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        {KINDS.map(k => {
          const on = sub.kind === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onChange({ ...sub, kind: k, kindBy: 'user' })}
              style={{ ...S.btnGhost, minHeight: 44, padding: '8px 6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontWeight: on ? 700 : 500,
                color: on ? T.tx : T.tx2, background: on ? alpha(DOT[k], 0.14) : 'transparent', borderColor: on ? alpha(DOT[k], 0.6) : T.bd2 }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: DOT[k] }} />{KIND_LABEL[k]}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 10, color: T.tx3, marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {mine ? <>Your choice · used for &ldquo;{sub.name.trim() || 'this name'}&rdquo; on every sheet
          <button type="button" className="touch44" onClick={() => onChange({ ...sub, kind: undefined, kindBy: undefined })}
            style={{ background: 'none', border: 'none', color: T.ac2, fontSize: 10, padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>Let the app decide</button></>
          : sub.kind ? `Found by ${sub.kindBy === 'ai' ? 'AI' : 'the app'} · tap another to change it`
          : 'Labelled by itself when you save · or tap one'}
      </div>
    </div>
  );
}
