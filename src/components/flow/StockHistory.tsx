// "Stock received" on a Ready stock step: add a lot (date, quantity, a note
// such as the size split), see every lot with who entered it, remove a wrong
// one, and share the whole thing with the warehouse as a PDF. The step's
// Done is the total of the lots — the database keeps it; onStep() shows it
// on the canvas straight away.
import { useEffect, useState } from 'react';
import { flowUnit } from './flowModel';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import ConfirmModal, { useConfirm } from '../ui/ConfirmModal';
import { listStock, addStock, removeStock, stockNames, stockTotal, stepAfter, todayIST, fmtDate } from './flowStock';
import { shareStockNote } from './stockNote';
import SizeQty from './SizeQty';
import { useSkuSizes, sizeLots, bySize, type SizeDraft } from './flowSizes';
import type { FlowPipeline, FlowStep, FlowStockEntry } from '../../types/flow';

export default function StockHistory({ pipeline, step, qcPassed, onStep, onHas, addToast }: {
  pipeline: FlowPipeline;
  step: FlowStep;
  /** Whole sets QC has passed on this pipeline — stock cannot be more. null = the pipeline has no QC step. */
  qcPassed: number | null;
  /** The step's new done / status after a lot was added or removed (already saved by the database). */
  onStep: (patch: Partial<FlowStep>) => void;
  /** Whether the step has any lot — its Done box is then read-only. */
  onHas: (has: boolean) => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [rows, setRows] = useState<FlowStockEntry[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [f, setF] = useState({ date: todayIST(), note: '' });
  const [qty, setQty] = useState<SizeDraft>({});
  const sz = useSkuSizes(pipeline.sku);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'add' | 'share'>('');
  const { ask, modalProps } = useConfirm();
  const unit = flowUnit(step.unit) || 'pcs';

  const show = (next: FlowStockEntry[]) => { setRows(next); onHas(next.length > 0); void stockNames(next).then(n => setNames(p => ({ ...p, ...n }))); };
  useEffect(() => {
    let alive = true;
    setRows(null); setError(''); setQty({}); setF({ date: todayIST(), note: '' });
    listStock(step.id).then(r => { if (alive) show(r); }).catch(e => { if (alive) { setRows([]); setError(friendlyError(e)); } });
    return () => { alive = false; };
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    const lots = sizeLots(qty), total = Math.round(lots.reduce((s, l) => s + l.qty, 0) * 1000) / 1000;
    if (!lots.length) { setError(sz.sizes.length ? 'Enter how many reached stock, under each size.' : 'Enter how many reached stock.'); return; }
    if (!f.date || f.date > todayIST()) { setError('The date cannot be in the future.'); return; }
    const after = Math.round((stockTotal(rows ?? []) + total) * 1000) / 1000;
    if (qcPassed != null && after > qcPassed) { setError(`QC has passed ${qcPassed} ${unit}. This would make ${after} in ready stock — enter what came in at the QC step first.`); return; }
    setError(''); setBusy('add');
    try {
      const added = await addStock(step, { date: f.date, lots, note: f.note });
      const next = [...(rows ?? []), ...added].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at));
      show(next); onStep(stepAfter(step, next));
      setQty({}); setF({ date: todayIST(), note: '' });
      addToast(`${total} ${unit} added to ready stock`, 'success');
    } catch (e) { setError(friendlyError(e)); addToast(friendlyError(e), 'error'); } finally { setBusy(''); }
  };
  const remove = async (r: FlowStockEntry) => {
    if (!await ask({ title: 'Remove this lot?', message: `${Number(r.qty)} ${unit}${r.size ? ` of size ${r.size}` : ''} on ${fmtDate(r.entry_date)} will be taken out of ready stock.`, confirmLabel: 'Remove', danger: true })) return;
    try {
      await removeStock(r.id);
      const next = (rows ?? []).filter(x => x.id !== r.id);
      show(next); onStep(stepAfter(step, next));
      addToast('Lot removed', 'success');
    } catch (e) { addToast(friendlyError(e), 'error'); }
  };
  const share = async () => {
    setBusy('share');
    try { if (await shareStockNote(pipeline, step, rows ?? [], names, sz)) addToast('Ready stock note is ready', 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); } finally { setBusy(''); }
  };

  const total = stockTotal(rows ?? []), plan = Number(step.qty_planned) || 0;
  const saving = busy !== '';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ ...S.fLabel, marginBottom: 0 }}>Stock received</span>
        <button type="button" onClick={share} disabled={saving || !rows?.length} style={{ ...S.btnGhost, minHeight: 36, pointerEvents: saving ? 'none' : 'auto', opacity: saving || !rows?.length ? 0.5 : 1 }}>{busy === 'share' ? 'Preparing…' : 'Share PDF'}</button>
      </div>
      {qcPassed != null && <div style={{ fontSize: 11, color: T.tx2 }}>QC has passed <b style={{ fontFamily: T.mono }}>{qcPassed}</b> · <b style={{ fontFamily: T.mono }}>{Math.max(0, Math.round((qcPassed - stockTotal(rows ?? [])) * 1000) / 1000)}</b> can still go to stock</div>}
      {sz.label && <div style={{ fontSize: 11, color: T.tx3 }}>{sz.label}</div>}
      <SizeQty sizes={sz.sizes} unit={unit} value={qty} onChange={setQty} onEnter={add} />
      <input type="date" aria-label="Date the stock came" value={f.date} max={todayIST()} onChange={e => setF({ ...f, date: e.target.value })} style={S.fDate} />
      <input aria-label="Note" placeholder="Note — sizes, rack, bundle no." value={f.note} onKeyDown={e => { if (e.key === 'Enter') add(); }} onChange={e => setF({ ...f, note: e.target.value })} style={S.fInput} />
      {error && <div role="alert" style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
      <button type="button" onClick={add} disabled={saving} style={{ ...S.btnPrimary, minHeight: 36, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{busy === 'add' ? 'Saving…' : '+ Add to ready stock'}</button>
      {rows === null && <div style={{ fontSize: 11, color: T.tx3 }}>Loading the history…</div>}
      {rows?.length === 0 && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>No lots yet.{Number(step.qty_done) > 0 ? ` Done shows ${Number(step.qty_done)} typed earlier — the first lot you add here replaces it with the history total.` : ' Add each lot as it reaches stock and the dates stay on record.'}</div>}
      {!!rows?.length && (
        <div style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden' }}>
          {[...rows].reverse().map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px 6px 10px', borderBottom: `1px solid ${T.bd}` }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 12, color: T.tx }}><span style={{ fontFamily: T.mono, fontWeight: 600 }}>{Number(r.qty)} {unit}</span>{r.size ? ` ${r.size}` : ''} · {fmtDate(r.entry_date)}</span>
                <span style={{ fontSize: 11, color: T.tx3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[r.note, r.entered_by ? `by ${r.entered_by}` : r.created_by && names[r.created_by] ? `by ${names[r.created_by]}` : ''].filter(Boolean).join(' · ') || '—'}</span>
              </span>
              <button type="button" onClick={() => remove(r)} aria-label={`Remove the lot of ${fmtDate(r.entry_date)}`} style={{ ...S.btnGhost, minWidth: 36, minHeight: 36, padding: 0, fontSize: 16, lineHeight: 1, border: 'none' }}>&#215;</button>
            </div>
          ))}
          <div style={{ padding: '8px 10px', fontSize: 11, color: T.tx2 }}>
            <span style={{ fontFamily: T.mono, fontWeight: 600, color: T.tx }}>{total}{plan ? ` of ${plan}` : ''} {unit}</span> in stock{plan && total < plan ? ` · ${Math.round((plan - total) * 1000) / 1000} to come` : ''} · {rows.length} entr{rows.length === 1 ? 'y' : 'ies'}
            {bySize(rows, sz.sizes) && <div style={{ marginTop: 3, color: T.tx3 }}>By size: {bySize(rows, sz.sizes)}</div>}
          </div>
        </div>
      )}
      <ConfirmModal {...modalProps} />
    </div>
  );
}
