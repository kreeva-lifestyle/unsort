// The right-hand panel for one step: what it is, who does it, how much is
// planned and done, its status, the PO / job work it is linked to, what it
// waits for, its files, and Remove. Text saves when you leave the field;
// choices save at once. A step has no due date of its own: the pipeline has
// one (owner, 9 Dec 2026).
import { useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { KINDS, STEP_STATUS, UNITS, flowUnit, tint } from './flowModel';
import LinkPicker from './LinkPicker';
import FlowAttachments from './FlowAttachments';
import StepPeople from './StepPeople';
import PersonPick, { PickNotes } from './PersonPick';
import VendorPick from './VendorPick';
import { stepWaits } from './flowRules';
import StockHistory from './StockHistory';
import QcReceipts from './QcReceipts';
import CutEntries from './CutEntries';
import { fmtDate } from './flowStock';
import { useSkuSizes, parseSplit } from './flowSizes';
import type { FlowStep, FlowEdge, FlowAttachment, FlowStepStatus, FlowPipeline } from '../../types/flow';
import type { LinkInfo } from './flowData';

const label = S.fLabel;

export default function StepInspector({ step, pipeline, onLocal, sku, steps, edges, links, files, people, floor, onPatch, onRemove, onFiles, onReload, addToast }: {
  step: FlowStep;
  pipeline: FlowPipeline;
  /** Show a change the database has already made to this step (Ready stock lots keep Done themselves). */
  onLocal: (patch: Partial<FlowStep>) => void;
  /** The pipeline's SKU — the link picker opens on its orders. */
  sku: string | null;
  steps: FlowStep[];
  edges: FlowEdge[];
  links: Record<string, LinkInfo>;
  files: FlowAttachment[];
  /** Names already used on other steps — offered as you type "Who". */
  people: string[];
  /** The active Flow people by the work they do: a Cutting, Stitching, QC or Ready stock name is picked from these, never typed. */
  floor: { cutting: string[]; tailor: string[]; qc: string[]; stock: string[] };
  onPatch: (patch: Partial<FlowStep>) => void;
  onRemove: () => void;
  onFiles: (next: FlowAttachment[]) => void;
  /** Read the pipeline again (a cut entry was removed, so the cards changed in the database). */
  onReload: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const k = KINDS[step.kind];
  const [f, setF] = useState({ title: step.title, assignee: step.assignee ?? '', planned: step.qty_planned?.toString() ?? '', done: String(step.qty_done ?? 0), notes: step.notes ?? '' });
  useEffect(() => {
    setF({ title: step.title, assignee: step.assignee ?? '', planned: step.qty_planned?.toString() ?? '', done: String(step.qty_done ?? 0), notes: step.notes ?? '' });
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mtr or Pcs. What was typed before ("Meter") reads as one of the two; a unit that is neither stays shown until changed.
  const unit = flowUnit(step.unit);
  // Names are picked wherever a list exists (owner, 9 Dec 2026, "smart map"): Flow people for the four floor steps,
  // the design's linked contacts for purchase and job work. Packing and "other" steps have no list, so they stay typed.
  const pick = step.kind === 'cutting' ? floor.cutting : step.kind === 'stitching' ? floor.tailor : step.kind === 'qc' ? floor.qc : step.kind === 'stock' ? floor.stock : null;
  const word = step.kind === 'stitching' ? 'tailor' : step.kind === 'cutting' ? 'cutting master' : step.kind === 'qc' ? 'QC person' : step.kind === 'stock' ? 'stock person' : 'person';
  const byName = step.kind === 'cutting' || step.kind === 'stitching';   // the floor finds this work by the name on it
  const waits = stepWaits(step, steps, edges);   // steps follow the arrows: not Done before the steps joined before it are
  // One cutting master on the floor: his name is what a cutting card starts with (FlowCanvas saves it on cards that
  // have none) — while the pipeline is open; a finished or cancelled one keeps what it has.
  const live = pipeline.status === 'planning' || pipeline.status === 'running';
  const only = step.kind === 'cutting' && live && floor.cutting.length === 1 ? floor.cutting[0] : undefined;
  const num = (v: string) => { const n = parseFloat(v); return isNaN(n) || n < 0 ? null : Math.round(n * 1000) / 1000; };
  const blurText = (key: 'title' | 'assignee' | 'notes') => () => {
    const v = f[key].trim();
    if (v !== ((step[key] as string | null) ?? '')) onPatch({ [key]: key === 'title' ? v : v || null });
  };
  const waitsFor = edges.filter(e => e.to_step === step.id).map(e => steps.find(s => s.id === e.from_step)).filter(Boolean) as FlowStep[];
  const linkKind = step.kind === 'po' ? 'po' : step.kind === 'jobwork' ? 'jobwork' : null;
  const linkId = linkKind === 'po' ? step.po_id : step.jobwork_order_id;
  // Several people on the step: their rows replace the single name, and Done is their total.
  const many = !linkKind && (step.people?.length ?? 0) > 0;
  // A design with sizes is given out size by size at cutting and stitching: those steps always show the list.
  const sz = useSkuSizes(sku);
  const bySizes = step.kind === 'cutting' || step.kind === 'stitching' ? sz.sizes : [];
  // The pieces of the set, for the same two steps: from the master sheet, else from the pipeline's QC step.
  const parts = step.kind === 'cutting' || step.kind === 'stitching' ? (sz.parts.length ? sz.parts : [...new Set(steps.filter(s => s.kind === 'qc').flatMap(s => s.components ?? []))]) : [];
  const list = many || bySizes.length > 0 || parts.length > 1;
  // Ready stock may not pass what QC has passed (the database refuses it too); null = the pipeline has no QC step.
  const qcSteps = steps.filter(s => s.kind === 'qc');
  const qcPassed = qcSteps.length ? qcSteps.reduce((t, s) => t + Number(s.qty_done || 0), 0) : null;
  // Ready stock: once lots are entered, Done is their total. QC: once receipts are entered, Done is the whole sets.
  const [lots, setLots] = useState(false);
  useEffect(() => { setLots(false); }, [step.id]);
  // A purchase order or job work step takes its Done and its status from the order — nobody types them (owner, 9 Dec 2026).
  const fixed = !!linkKind || many || lots;
  const stepNames = Object.fromEntries(steps.map(s => [s.id, s.title || KINDS[s.kind].label]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={{ display: 'inline-flex', alignSelf: 'flex-start', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 6, background: tint(k.color, 0.12), color: k.color, border: `1px solid ${tint(k.color, 0.25)}`, fontSize: 11, fontWeight: 500 }}>{k.label}</span>
      <div><label style={label} htmlFor="fs-title">Name</label>
        <input id="fs-title" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} onBlur={blurText('title')} placeholder={k.label} style={S.fInput} /></div>
      {linkKind && <div><span style={label}>Linked {linkKind === 'po' ? 'purchase order' : 'job work'}</span>
        <LinkPicker kind={linkKind} sku={sku} linkedId={linkId} info={linkId ? links[linkId] ?? null : null} addToast={addToast}
          onPick={id => onPatch(linkKind === 'po' ? { po_id: id } : { jobwork_order_id: id })} /></div>}
      <div><label style={label} htmlFor="fs-who">{step.kind === 'stitching' ? (list ? 'Tailors' : 'Tailor') : step.kind === 'cutting' ? 'Cutting master' : 'Who does it'}</label>
        {linkKind && <VendorPick kind={linkKind} sku={sku} linked={!!linkId} value={(linkId ? links[linkId]?.vendor : null) ?? step.assignee ?? ''} onChange={v => onPatch({ assignee: v })} />}
        {!linkKind && !list && pick && <div style={{ marginBottom: 6 }}>
          <PersonPick id="fs-who" value={step.assignee ?? ''} names={pick} auto={!!only} blank={`Choose the ${word}`} label={word} onChange={v => onPatch({ assignee: v || null })} style={S.fInput} />
          <PickNotes names={pick} used={[step.assignee ?? '']} word={word} open={step.kind === 'cutting'} byName={byName} /></div>}
        {!linkKind && !list && !pick && <input id="fs-who" list="flow-people" value={f.assignee} onChange={e => setF({ ...f, assignee: e.target.value })} onBlur={blurText('assignee')} placeholder="Name" style={{ ...S.fInput, marginBottom: 6 }} />}
        {!linkKind && <StepPeople key={step.id} step={step} word={word} names={people} pick={pick} only={only} byName={byName} sizes={bySizes} parts={parts} plan={parseSplit(pipeline.sizes, sz.sizes)} onPatch={onPatch} />}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <div><label style={label} htmlFor="fs-plan">Planned</label>
          <input id="fs-plan" inputMode="decimal" value={f.planned} onKeyDown={e => numericKeyDown(e)} onChange={e => setF({ ...f, planned: e.target.value })}
            onBlur={() => { const v = num(f.planned); if (v !== (step.qty_planned ?? null)) onPatch({ qty_planned: v }); }} style={{ ...S.fInput, fontFamily: T.mono }} /></div>
        <div><label style={label} htmlFor="fs-done">{linkKind ? 'Done · from the order' : many ? 'Done · total' : lots ? (step.kind === 'qc' ? 'Done · whole sets' : 'Done · from lots') : 'Done'}</label>
          <input id="fs-done" inputMode="decimal" readOnly={fixed} value={fixed ? String(step.qty_done ?? 0) : f.done} onKeyDown={e => numericKeyDown(e)} onChange={e => setF({ ...f, done: e.target.value })}
            onBlur={() => { if (fixed) return; const v = num(f.done) ?? 0; if (v !== Number(step.qty_done)) onPatch({ qty_done: v, ...(step.qty_planned && v >= Number(step.qty_planned) ? { status: 'done' as const } : v > 0 && step.status === 'planned' ? { status: 'active' as const } : {}) }); }} style={{ ...S.fInput, fontFamily: T.mono }} /></div>
        <div><label style={label} htmlFor="fs-unit">Unit</label>
          <select id="fs-unit" value={unit} onChange={e => onPatch({ unit: e.target.value || null })} style={{ ...S.fInput, padding: '8px 6px' }}>
            {!UNITS.some(u => u.value === unit) && <option value={unit}>{unit || 'Choose'}</option>}
            {UNITS.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
          </select></div>
      </div>
      {linkKind
        ? <div><span style={label}>Status</span>
            <div role="group" aria-label="Status" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, fontSize: 13, color: T.tx }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: STEP_STATUS[step.status].color, flexShrink: 0 }} />{STEP_STATUS[step.status].label}</div>
            <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>{linkId
              ? `Follows the ${linkKind === 'po' ? 'purchase order' : 'job work'} by itself: Done once it is received, In progress until then.`
              : `Link the ${linkKind === 'po' ? 'purchase order' : 'job work'} above. The status and Done then follow it by themselves.`}</div>
            {waits.length > 0 && linkId && links[linkId]?.complete && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>The job work is received. This step turns Done by itself once the steps before it are finished ({waits.join(', ')}).</div>}</div>
        : <div><label style={label} htmlFor="fs-status">Status</label>
            <select id="fs-status" value={step.status} onChange={e => onPatch({ status: e.target.value as FlowStepStatus })} style={S.fInput}>
              {(Object.keys(STEP_STATUS) as FlowStepStatus[]).map(s => <option key={s} value={s}>{STEP_STATUS[s].label}</option>)}
            </select>
            {waits.length > 0 && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginTop: 4 }}>{step.qty_planned && Number(step.qty_done) >= Number(step.qty_planned)
              ? `The count is complete. It turns Done by itself once the steps before it are finished (${waits.join(', ')}).`
              : `It cannot be Done until the steps before it are finished (${waits.join(', ')}).`}</div>}
            {step.status === 'blocked' && !step.stuck_reason && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginTop: 4 }}>Stuck goes back to In progress by itself when work is entered on this step again.</div>}</div>}
      {step.status === 'blocked' && step.stuck_reason && <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, lineHeight: 1.5, color: T.re }}>
        <b>Stuck: {step.stuck_reason}</b>{step.stuck_note ? ` — ${step.stuck_note}` : ''}{step.stuck_by ? ` · told by ${step.stuck_by}` : ''}{step.stuck_at ? ` on ${fmtDate(step.stuck_at.slice(0, 10))}` : ''}. It goes back to In progress by itself when {step.stuck_by || 'the same person'} enters work on this step again; or change the status yourself.</div>}
      {step.kind === 'cutting' && <CutEntries key={step.id} step={step} onChanged={onReload} addToast={addToast} />}
      {step.kind === 'stitching' && qcSteps.length > 0 && many && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>A tailor’s Done fills itself from what QC receives from him. To correct it, remove the wrong receipt on the QC step.</div>}
      {step.kind === 'qc' && <QcReceipts key={step.id} step={step} sku={sku} steps={steps} onPatch={onPatch} onLocal={onLocal} onHas={setLots} addToast={addToast} />}
      {step.kind === 'stock' && !linkKind && <StockHistory key={step.id} pipeline={pipeline} step={step} qcPassed={qcPassed} onStep={onLocal} onHas={setLots} addToast={addToast} />}
      <div><span style={label}>Starts when</span>
        {waitsFor.length === 0 && <div style={{ fontSize: 11, color: T.tx3 }}>Nothing before it — it can start any time.</div>}
        {waitsFor.map(w => (
          <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '6px 0', borderBottom: `1px solid ${T.bd}` }}>
            <span style={{ color: T.tx2 }}>{w.title || KINDS[w.kind].label}</span><span style={{ color: STEP_STATUS[w.status].color }}>{STEP_STATUS[w.status].label}</span>
          </div>
        ))}
      </div>
      <div><label style={label} htmlFor="fs-notes">Note</label>
        <textarea id="fs-notes" rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} onBlur={blurText('notes')} placeholder="Anything the next person should know" style={{ ...S.fInput, height: 'auto', minHeight: 56, resize: 'vertical' }} /></div>
      <FlowAttachments pipelineId={step.pipeline_id} stepId={step.id} files={files} stepNames={stepNames} onChange={onFiles} addToast={addToast} />
      <button type="button" onClick={onRemove} title="Or press Delete on the keyboard" style={{ ...S.btnDanger, minHeight: 36 }}>Remove step</button>
    </div>
  );
}
