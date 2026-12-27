// Save stops here when a costing line is still unlabelled after the rules
// and the AI (owner, 27 Dec 2026: "Labelling is necessary. If AI is not able
// to judge, ask the user to manually select the type"). Each such line gets
// Fabric / Material / Jobwork buttons; Save finishes once every line has
// one, and each pick is the owner's own label — kept, and learned for that
// name on every sheet. Cancel saves nothing. A choice pop-up: a tap outside
// does not close it (owner, 27 Nov 2026); ×, Cancel and Back do.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S, alpha } from '../../../lib/theme';
import { useModalLock } from '../../../hooks/useModalLock';
import { useBackClose } from '../../../hooks/useBackClose';
import { selectedSupplier, type SubKind } from './costingModel';
import { KIND_LABEL, KINDS, type KindGap } from './costingKinds';

const DOT: Record<SubKind, string> = { fabric: T.vz1, material: T.vz2, jobwork: T.vz3 };

export default function KindAsk({ gaps, onDone, onClose }: { gaps: KindGap[]; onDone: (picks: Record<string, SubKind>) => void; onClose: () => void }) {
  const [picks, setPicks] = useState<Record<string, SubKind>>({});
  useModalLock();
  useBackClose(true, onClose);
  const left = gaps.filter(g => !picks[`${g.ci}.${g.si}`]).length;
  return createPortal(
    <div style={S.modalOverlay} onClick={e => e.stopPropagation()}>
      <div className="modal-inner" role="dialog" aria-modal="true" aria-labelledby="kind-ask-title" style={{ ...S.modalBox, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={S.modalHead}>
          <span id="kind-ask-title" style={S.modalTitle}>What is each line?</span>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '14px 18px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
          <div style={{ fontSize: 12, color: T.tx2, lineHeight: 1.5, marginBottom: 12 }}>
            {gaps.length === 1 ? 'The app could not tell what this line is. Pick one to save the sheet' : `The app could not tell what these ${gaps.length} lines are. Pick one for each to save the sheet`} — your choice is used for that name on every sheet.
          </div>
          {gaps.map(g => {
            const key = `${g.ci}.${g.si}`;
            const sup = selectedSupplier(g.sub)?.name.trim();
            return (
              <div key={key} style={{ borderTop: `1px solid ${T.bd}`, padding: '10px 0' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.sub.name.trim() || 'Unnamed line'}</div>
                <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>{[g.comp.trim(), `${g.sub.qty || 0} ${g.sub.unit || ''}`.trim(), sup].filter(Boolean).join(' · ')}</div>
                <div role="radiogroup" aria-label={`${g.sub.name.trim() || 'This line'} is`} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 8 }}>
                  {KINDS.map(k => {
                    const on = picks[key] === k;
                    return (
                      <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setPicks(p => ({ ...p, [key]: k }))}
                        style={{ ...S.btnGhost, minHeight: 44, padding: '8px 6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontWeight: on ? 700 : 500,
                          color: on ? T.tx : T.tx2, background: on ? alpha(DOT[k], 0.14) : 'transparent', borderColor: on ? alpha(DOT[k], 0.6) : T.bd2 }}>
                        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: DOT[k] }} />{KIND_LABEL[k]}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ padding: '12px 18px', borderTop: `1px solid ${T.bd}`, display: 'flex', gap: 8, justifyContent: 'flex-end', flexShrink: 0 }}>
          <button type="button" onClick={onClose} style={{ ...S.btnGhost, minHeight: 44 }}>Cancel</button>
          <button type="button" onClick={() => left === 0 && onDone(picks)} disabled={left > 0}
            style={{ ...S.btnPrimary, minHeight: 44, opacity: left > 0 ? 0.5 : 1, pointerEvents: left > 0 ? 'none' : 'auto' }}>
            {left > 0 ? `Pick ${left} more` : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
