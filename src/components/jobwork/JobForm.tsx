// New / edit job. Jobworker comes from the Purchase Orders vendor master
// (quick-add included); picking the SKU looks up its costing sheet, whose
// components become chips — choosing one offers its outside-work rate
// (JOBWORK ₹523…) and lists its fabric lines. Several components can be lit.
// A new job can be saved as a draft and finished later (jobworkDrafts.ts).
// Started from a fabric PO (`prefill`) it comes filled and carries the fabric (PoFabricNote).
// An Embroidery job names no component (owner, 18 Dec 2026: "component sent is not required"); it shows the design's stock and fabric POs and lists sub-components (JobEmbroidery).
import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import { useModalLock } from '../../hooks/useModalLock';
import { useBackClose } from '../../hooks/useBackClose';
import JobworkerField from './JobworkerField';
import SkuInput from '../ui/SkuInput';
import SuggestInput from '../ui/SuggestInput';
import DateInput from '../ui/DateInput';
import SkuThumb from '../ui/SkuThumb';
import MaterialRows from './MaterialRows';
import { JOB_TYPES, QTY_UNITS, today, inr, unitLabel, validQty, isEmbroidery, type JobDetail } from './jobworkModel';
import { saveJob, costingFor, type JobDraft, type MaterialDraft, type CostingRef } from './jobworkApi';
import { rateHints, materialHints, rowsAfterPick, stitchRates } from './jobworkCosting';
import ComponentField from './ComponentField';
import { createFromDraft, startForm, toDraftForm, rowsToSave } from './jobworkDrafts';
import { startFromPo, type JobPrefill } from './jobworkFromPo';
import PoFabricNote from './PoFabricNote';
import JobEmbroidery from './JobEmbroidery';
import SkuFabricTable from './SkuFabricTable';
import { forSave } from './jobworkEmbroidery';
import JobFormActions, { useLeaveGuard, type Busy } from './JobFormActions';
import ConfirmModal from '../ui/ConfirmModal';
import type { JobworkDraft } from '../../types/database';

export default function JobForm({ edit, draft = null, prefill = null, onClose, onSaved, onDrafts, addToast }: {
  edit: JobDetail | null;
  /** A saved draft to finish (new jobs only). */
  draft?: JobworkDraft | null;
  /** A new job started from a fabric PO (no draft: the PO is the record). */
  prefill?: JobPrefill | null;
  onClose: () => void;
  onSaved: (id: string) => void;
  /** A draft was saved, discarded or turned into a job. */
  onDrafts?: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  useModalLock();
  const j = edit?.job;
  const [start] = useState(() => startForm(edit, edit ? null : draft, prefill));
  const [handover, setHandover] = useState(true);
  const [d, setD] = useState<JobDraft>(start.d);
  const [mats, setMats] = useState<MaterialDraft[]>(start.mats);
  // A draft keeps the job date only once someone picked it (else: the day it is finished).
  const [dateSet, setDateSet] = useState(!!draft?.form.job_date);
  const draftForm = () => toDraftForm(dateSet ? d : { ...d, job_date: '' }, mats);
  // Changed = the form, the fabric to give now or the hand-over switch (the costing link is looked up, not typed).
  const dirtyKey = (x: JobDraft, ms: MaterialDraft[], h: boolean) => JSON.stringify([toDraftForm({ ...x, costing_product_id: null }, ms), ms.filter(m => m.po_item_id).map(m => m.send_qty ?? ''), h]);
  const [startKey] = useState(() => dirtyKey(start.d, start.mats, true));
  const guard = useLeaveGuard({ dirty: () => dirtyKey(d, mats, handover) !== startKey, keepable: !j && !prefill, draftId: edit ? null : draft?.id ?? null,
    form: draftForm, onClose, onDrafts: () => onDrafts?.(), addToast });
  useBackClose(true, guard.back);
  const locked = useMemo(() => new Set(edit?.entries.flatMap(e => e.jobwork_entry_lines.map(l => l.material_id)) ?? []), [edit]);
  const [costing, setCosting] = useState<CostingRef | null>(null);
  // The photo is asked for only once the SKU is real (picked, or an existing job / costing sheet) — never per keystroke.
  const [picked, setPicked] = useState(!!edit || !!draft?.form.sku || !!prefill);
  // …and only once the code has settled: typing DRS177 passes DRS1 and DRS17, which must not each cost a Dropbox lookup.
  const [thumbSku, setThumbSku] = useState(edit ? edit.job.sku : draft?.form.sku ?? prefill?.d.sku ?? '');
  useEffect(() => {
    if (!(picked || costing) || !d.sku.trim()) { setThumbSku(''); return; }
    const t = setTimeout(() => setThumbSku(d.sku.trim()), 800);
    return () => clearTimeout(t);
  }, [picked, costing, d.sku]);
  const [busy, setBusy] = useState<Busy>('');
  const draftId = edit ? null : draft?.id ?? null;
  const [error, setError] = useState('');
  const patch = (p: Partial<JobDraft>) => { setD(x => ({ ...x, ...p })); setError(''); };

  // A jobworker pick fills "Type of job" with their last job's type (owner's
  // ask); a typed type is never replaced, only an earlier auto-fill — which a
  // jobworker with no jobs yet clears again.
  const typeAuto = useRef(false);
  const lastType = (t: string) => setD(x => { if (x.job_type.trim() && !typeAuto.current) return x; typeAuto.current = !!t; return x.job_type === t ? x : { ...x, job_type: t }; });
  const emb = isEmbroidery(d.job_type), comp = emb ? '' : d.component;
  const hints = costing && comp ? rateHints(costing.components, comp) : [];
  const fromCosting = costing && comp ? materialHints(costing.components, comp) : [];
  const missing = fromCosting.filter(f => !mats.some(m => m.name.trim().toLowerCase() === f.name.toLowerCase()));
  // The lit components bring their fabric lines (a fresh job with nothing typed —
  // an existing one gets the "add from costing" button) and their one rate while none is typed.
  const fillFrom = (c: CostingRef, comp: string) => {
    if (!edit) setMats(ms => rowsAfterPick(c.components, comp, ms));
    const h = rateHints(c.components, comp);
    if (h.length === 1) setD(x => (x.rate.trim() ? x : { ...x, rate: String(h[0].rate) }));
  };
  const pickComponent = (c: string) => { patch({ component: c }); if (costing) fillFrom(costing, c); };
  const dRef = useRef(d); dRef.current = d;

  // Look the SKU's costing sheet up once the code settles; a component picked before it arrived gets its lines and rate then.
  useEffect(() => {
    const sku = d.sku.trim();
    if (sku.length < 3) { setCosting(null); return; }
    const t = setTimeout(async () => {
      const { costing: c, error: err } = await costingFor(sku);
      if (err) { addToast(friendlyError(err), 'error'); return; }
      setCosting(c);
      if (!edit /* an existing job keeps its costing sheet while its SKU stays */ || sku.toUpperCase() !== edit.job.sku.trim().toUpperCase()) setD(x => ({ ...x, costing_product_id: c?.id ?? null }));
      if (c && dRef.current.component.trim() && !isEmbroidery(dRef.current.job_type)) fillFrom(c, dRef.current.component);
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fillFrom reads live state through refs and updaters
  }, [d.sku, addToast]);

  const submit = async () => {
    if (busy) return;
    if (!d.vendor_name.trim()) return setError('Pick the jobworker');
    if (!d.sku.trim()) return setError('Enter the SKU');
    if (!d.job_type.trim()) return setError('Pick the type of job');
    if (!validQty(d.pieces, d.qty_unit) || Number(d.pieces) <= 0)
      return setError(d.qty_unit === 'm' ? 'Meters must be above 0, up to 2 decimals (e.g. 8.80)' : 'Pieces must be a whole number above 0');
    if (d.expected_date && d.expected_date < d.job_date) return setError('Expected back cannot be before the job date');
    const rows = rowsToSave(mats), out = forSave(d, emb);
    if (out.error) return setError(out.error);
    setBusy('job');
    const { id, error: err } = prefill ? await startFromPo(prefill.po.id, out.d, rows, handover) : draftId ? await createFromDraft(draftId, out.d, rows, draftForm()) : await saveJob(j?.id ?? null, out.d, rows);
    setBusy('');
    if (draftId) onDrafts?.();
    if (err || !id) { setError(friendlyError(err)); return; }
    addToast(j ? `JW #${j.jw_number} updated` : prefill ? `Job created from PO #${prefill.po.number}` : 'Job created', 'success');
    onSaved(id);
  };

  const chip = (on: boolean): React.CSSProperties => ({ ...S.btnGhost, ...S.btnSm, minHeight: 32, borderRadius: 999, padding: '5px 12px', fontSize: 11, ...(on ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) });
  const field = (label: string, req: boolean, node: React.ReactNode) =>
    <div style={{ minWidth: 0 }}><label style={S.fLabel}>{label} {req && <span style={{ color: T.re }}>*</span>}</label>{node}</div>;
  return createPortal(
    <div style={S.modalOverlay}>
      <div className="modal-inner jw-form" style={{ ...S.modalBox, width: 560 }} onClick={e => e.stopPropagation()}>
        <div className="jw-form-head" style={S.modalHead}>
          <span style={S.modalTitle}>{j ? `Edit JW #${j.jw_number}` : prefill ? `Jobwork from PO #${prefill.po.number}` : draftId ? 'Draft job' : 'New job'}</span>
          <button type="button" onClick={guard.request} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div className="jw-form-body" style={{ padding: '14px 18px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}
          // Enter saves from the number fields only — in the suggestion boxes Enter picks the highlighted entry.
          onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLInputElement).type === 'number') { e.preventDefault(); submit(); } }}>
          {field('Jobworker', true, <JobworkerField name={d.vendor_name} phone={d.vendor_phone} vendorId={d.vendor_id} recent={!j} addToast={addToast}
            onPick={v => patch({ vendor_id: v.id, vendor_name: v.name, vendor_phone: v.phone })} onLastType={lastType} />)}
          <div className="two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {field('SKU', true, <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {thumbSku && <SkuThumb sku={thumbSku} size={36} radius={8} />}
              <div style={{ flex: 1, minWidth: 0 }}><SkuInput value={d.sku} sizes={false} onChange={v => { setPicked(false); patch({ sku: v.toUpperCase() }); }}
                onPick={(_p, _s, full) => { setPicked(true); patch({ sku: full }); }} style={{ ...S.fInput, width: '100%', textTransform: 'uppercase', fontFamily: T.mono }} /></div>
            </div>)}
            {field('Type of job', true, <SuggestInput value={d.job_type} onChange={v => { typeAuto.current = false; patch({ job_type: v }); }} options={JOB_TYPES}
              placeholder="e.g. Embroidery" style={{ ...S.fInput, width: '100%' }} />)}
          </div>
          {!emb && <ComponentField sku={d.sku} costing={costing} value={d.component} onPick={pickComponent} onChange={v => patch({ component: v })} />}
          <div className="two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {field(unitLabel(d.qty_unit), true, <div style={{ display: 'flex', gap: 6 }}>
              <input value={d.pieces} onChange={e => patch({ pieces: e.target.value })} onKeyDown={e => numericKeyDown(e)} aria-label="Quantity"
                type="number" min="0" step={d.qty_unit === 'm' ? '0.01' : '1'} inputMode={d.qty_unit === 'm' ? 'decimal' : 'numeric'} placeholder="0" style={{ ...S.fInput, flex: 1, minWidth: 0 }} />
              <select value={d.qty_unit} onChange={e => patch({ qty_unit: e.target.value as JobDraft['qty_unit'] })} aria-label="Unit" style={{ ...S.fInput, width: 92, flexShrink: 0 }}>
                {QTY_UNITS.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>)}
            {field(`Rate per ${d.qty_unit === 'm' ? 'meter' : 'piece'} (₹)`, false, <input value={d.rate} onChange={e => patch({ rate: e.target.value })} onKeyDown={e => numericKeyDown(e)}
              type="number" min="0" inputMode="decimal" placeholder="0" style={{ ...S.fInput, width: '100%' }} />)}
          </div>
          {hints.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: -4 }}>
              <span style={{ fontSize: 10, color: T.tx3 }}>Costing rate:</span>
              {hints.map(h => <button key={h.label} type="button" onClick={() => patch({ rate: String(h.rate) })} style={chip(Number(d.rate) === h.rate)}>{h.label} {inr(h.rate)}</button>)}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
            {field('Job date', true, <DateInput value={d.job_date} max={today()} onChange={e => { setDateSet(true); patch({ job_date: e.target.value }); }} style={{ width: '100%' }} />)}
            {field('Expected back', false, <DateInput value={d.expected_date} min={d.job_date} onChange={e => patch({ expected_date: e.target.value })} style={{ width: '100%' }} />)}
          </div>
          {prefill && <PoFabricNote poNumber={prefill.po.number} fabric={prefill.fabric} together={prefill.together} mats={mats} onMats={setMats} handover={handover} onHandover={setHandover} />}
          {emb && <JobEmbroidery sku={d.sku} rows={d.subcomponents} onChange={x => patch({ subcomponents: x })} auto={!edit} stitch={stitchRates(costing?.components)} />}
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
              <label style={{ ...S.fLabel, marginBottom: 0 }}>Material given</label>
              <span style={{ fontSize: 10, color: T.tx3 }}>unit · quantity — a row for each TP</span>
              {missing.length > 0 && (edit || mats.some(m => m.name.trim())) && <button type="button" className="jw-add" onClick={() => setMats([...mats.filter(m => m.name.trim()), ...missing])} style={{ ...chip(false), marginLeft: 'auto' }}>+ {missing.length} from costing</button>}
            </div>
            {emb && !prefill && <SkuFabricTable sku={d.sku} mats={mats} onMats={setMats} saved={edit?.materials} jw={j?.jw_number} />}
            <MaterialRows rows={mats} onChange={setMats} locked={locked} suggestions={fromCosting.map(f => f.name)} pieces={d.pieces} unit={d.qty_unit} />
          </div>
          {field('Notes', false, <textarea value={d.notes} onChange={e => patch({ notes: e.target.value })} rows={2} placeholder="Design, colour, special instructions…"
            style={{ ...S.fInput, width: '100%', height: 'auto', minHeight: 60, resize: 'vertical', lineHeight: 1.5 }} />)}
          {error && <div style={S.errorBox}>{error}</div>}
          <JobFormActions mode={j ? 'edit' : prefill ? 'po' : draftId ? 'draft' : 'new'} draftId={draftId} form={draftForm} busy={busy} setBusy={setBusy}
            setError={setError} onCancel={guard.request} onDrafts={() => { onDrafts?.(); onClose(); }} onSubmit={submit} addToast={addToast} />
          <ConfirmModal {...guard.modalProps} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
