// "Cut entries" on a cutting step: what the cutting master wrote down on the
// floor screen, newest first. The cards' Done is the total of these rows, so
// a wrong number is put right here — remove the entry and the card follows
// (the floor screens cannot remove anything; owner, 8 Dec 2026). Nothing
// shows until the first entry exists.
import { useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import ConfirmModal, { useConfirm } from '../ui/ConfirmModal';
import { listCuts, removeCut } from './flowCuts';
import { fmtDate } from './flowStock';
import type { FlowCutEntry, FlowStep } from '../../types/flow';

export default function CutEntries({ step, onChanged, addToast }: {
  step: FlowStep;
  /** An entry was removed: the cards changed in the database, load the pipeline again. */
  onChanged: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [rows, setRows] = useState<FlowCutEntry[] | null>(null);
  const [error, setError] = useState('');
  const { ask, modalProps } = useConfirm();
  const sig = JSON.stringify(step.people ?? []);
  // The cards move when an entry arrives from the floor, so the list is read again whenever they do.
  useEffect(() => {
    let alive = true;
    listCuts(step.id).then(r => { if (alive) { setRows(r); setError(''); } }).catch(e => { if (alive) setError(friendlyError(e)); });
    return () => { alive = false; };
  }, [step.id, sig]);
  const what = (r: FlowCutEntry) => [`${Number(r.qty)} pcs`, r.component || 'whole set', r.size].filter(Boolean).join(' · ');
  const remove = async (r: FlowCutEntry) => {
    if (!await ask({ title: 'Remove this cut entry?', message: `${what(r)} on ${fmtDate(r.entry_date)}${r.entered_by ? `, entered by ${r.entered_by},` : ''} will no longer be counted. The card’s Done goes down with it.`, confirmLabel: 'Remove', danger: true })) return;
    try { await removeCut(r.id); setRows(prev => (prev ?? []).filter(x => x.id !== r.id)); addToast('Cut entry removed', 'success'); onChanged(); }
    catch (e) { addToast(friendlyError(e), 'error'); }
  };
  if (error) return <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>;
  if (!rows?.length) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ ...S.fLabel, marginBottom: 0 }}>Cut entries · from the floor</span>
      <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>Done on the cards above is the total of these entries. To correct a number, remove the wrong entry.</div>
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px 6px 10px', borderTop: i ? `1px solid ${T.bd}` : undefined }}>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 12, color: T.tx }}><span style={{ fontFamily: T.mono, fontWeight: 600 }}>{Number(r.qty)} pcs</span> · {[r.component || 'whole set', r.size].filter(Boolean).join(' ')}</span>
              <span style={{ fontSize: 11, color: T.tx3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[fmtDate(r.entry_date), r.entered_by ? `by ${r.entered_by}` : '', r.note].filter(Boolean).join(' · ')}</span>
            </span>
            <button type="button" onClick={() => remove(r)} aria-label={`Remove the cut entry of ${fmtDate(r.entry_date)}`} style={{ ...S.btnGhost, minWidth: 36, minHeight: 36, padding: 0, fontSize: 16, lineHeight: 1, border: 'none' }}>&#215;</button>
          </div>
        ))}
      </div>
      <ConfirmModal {...modalProps} />
    </div>
  );
}
