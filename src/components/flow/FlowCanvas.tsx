// One pipeline on the canvas: the steps you can add (left), the board
// (middle) and the panel for whatever is selected (right) — a step, a
// connection, or nothing (= the pipeline itself, its files, save-as-template).
// The strip at the bottom counts where the pieces are.
import { useCallback, useEffect, useRef, useState } from 'react';
import { T, S } from '../../lib/theme';
import { useAuth } from '../../hooks/useAuth';
import ConfirmModal, { useConfirm } from '../ui/ConfirmModal';
import FlowPalette from './FlowPalette';
import FlowBoard, { type Selection } from './FlowBoard';
import StepInspector from './StepInspector';
import PipelineInspector from './PipelineInspector';
import { useFlowPipeline } from './useFlowPipeline';
import { deletePipeline } from './flowData';
import { friendlyError } from '../../lib/friendlyError';
import { KINDS, PIPE_STATUS, STEP_STATUS, qtyText, tint } from './flowModel';
import { startBlock, doneBlock, onlyMasterPatch, removeBlock } from './flowRules';
import { useDeleteKey } from './useDeleteKey';
import { useSkuFinds } from './skuFinds';
import { useSkuPhotos } from './SkuPhotos';
import { namesOf } from './flowPeople';
import { useSkuSizes } from './flowSizes';
import { shareFlowCard } from './flowCard';
import { useActiveRefetch } from '../../hooks/useActiveRefetch';
import { logSwallowed } from '../../lib/errorLogger';
import { listPeople } from './setup/setupData';

export default function FlowCanvas({ id, active, onBack, addToast }: { id: string; /** The Flow tab is the one showing. */ active: boolean; onBack: () => void; addToast: (m: string, t?: string) => void }) {
  const f = useFlowPipeline(id, addToast);
  const { profile } = useAuth();
  const { ask, modalProps } = useConfirm();
  const [sel, setSel] = useState<Selection>(null);
  const step = sel?.type === 'step' ? f.steps.find(s => s.id === sel.id) ?? null : null;
  const edge = sel?.type === 'edge' ? f.edges.find(e => e.id === sel.id) ?? null : null;
  // The floor screens write to this pipeline while it is open here: read it again when the admin comes back to it.
  useActiveRefetch(active, f.load);
  // The Flow people: a Cutting or Stitching name is picked from them (a card must carry the person's name exactly,
  // or the work shows on nobody's phone). Other steps offer them, and the names already on the pipeline, while typing.
  const [floorPeople, setFloorPeople] = useState<{ name: string; kind: string }[]>([]);
  const loadPeople = useCallback(() => { listPeople().then(r => setFloorPeople(r.filter(x => x.is_active).map(x => ({ name: x.name, kind: x.kind })))).catch(e => logSwallowed('flow: Flow people names', e)); }, []);
  useEffect(loadPeople, [loadPeople]);
  useActiveRefetch(active, loadPeople);
  const people = [...new Set([...f.steps.flatMap(namesOf), ...floorPeople.map(x => x.name)])];
  const ofKind = (k: string) => floorPeople.filter(x => x.kind === k).map(x => x.name);
  const floor = { cutting: ofKind('cutting'), tailor: ofKind('tailor'), qc: ofKind('qc'), stock: ofKind('stock') };
  // One cutting master on the floor: a cutting step or card with no name is his, saved straight away (owner, 9 Dec 2026).
  // Only while the pipeline is open: a finished one keeps what it has. A step whose save was refused is left alone,
  // so a refusal cannot repeat itself.
  const live = f.pipeline?.status === 'planning' || f.pipeline?.status === 'running';
  const only = live && floor.cutting.length === 1 ? floor.cutting[0] : '';
  const gaveUp = useRef(new Set<string>());
  useEffect(() => {
    if (!only) return;
    for (const s of f.steps) {
      const patch = gaveUp.current.has(s.id) ? null : onlyMasterPatch(s, only);
      if (patch) void f.patchStep(s.id, patch).then(ok => { if (!ok) gaveUp.current.add(s.id); });
    }
  }, [f.steps, only]); // eslint-disable-line react-hooks/exhaustive-deps
  const canDelete = ['admin', 'manager'].includes(profile?.role || '');
  const { finds } = useSkuFinds(f.pipeline?.sku);
  const photo = useSkuPhotos(f.pipeline?.sku, finds?.image ?? null).pics[0]?.thumb;
  const sz = useSkuSizes(f.pipeline?.sku);
  const [carding, setCarding] = useState(false);
  // The whole pipeline on one page, to print (flowCard.ts).
  const card = async () => {
    if (!f.pipeline) return;
    setCarding(true);
    try { if (await shareFlowCard(f.pipeline, f.steps, f.links, sz)) addToast('Flow card is ready', 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); } finally { setCarding(false); }
  };

  const removeStep = async () => {
    const why = step ? removeBlock(step, f.steps) : '';
    if (why) { addToast(why, 'error'); return; }
    if (!step || !await ask({ title: `Remove ${step.title || KINDS[step.kind].label}?`, message: 'Its connections go too. Linked POs and job work are not touched.', confirmLabel: 'Remove', danger: true })) return;
    setSel(null); f.removeStep(step.id);
  };
  const removeEdge = () => { if (edge) { setSel(null); f.removeEdge(edge.id); } };
  // Delete on the keyboard = the Remove button of what is selected (a step asks first, a connection does not).
  useDeleteKey(active && !!(step || edge), () => { if (step) void removeStep(); else removeEdge(); });

  if (f.error) return (
    <div className="page-pad" style={{ padding: 16 }}>
      <button type="button" onClick={onBack} style={S.btnGhost}>← Back</button>
      <div style={{ marginTop: 12, background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{f.error}</div>
    </div>
  );
  if (!f.pipeline) return <div style={{ padding: 40, textAlign: 'center', color: T.tx3, fontSize: 12 }}>Loading pipeline…</div>;
  const p = f.pipeline;
  const ps = PIPE_STATUS[p.status];

  const removePipeline = async () => {
    if (!await ask({ title: `Delete ${p.title}?`, message: 'All its steps, connections and files are deleted. Linked POs and job work stay as they are.', confirmLabel: 'Delete', danger: true })) return;
    try { await deletePipeline(p.id); addToast('Pipeline deleted', 'success'); onBack(); } catch (e) { addToast(friendlyError(e), 'error'); }
  };
  // Starting needs every purchase order and job work step linked; the database refuses it too.
  const start = async () => {
    const why = startBlock(f.steps);
    if (why) { addToast(why, 'error'); return; }
    if (await f.patchPipeline({ status: 'running' })) addToast('Pipeline started', 'success');
  };
  // Not before every planned set is through. After that, finishing with other steps still open asks first, naming them; a finished one can be reopened.
  const finish = async () => {
    const why = doneBlock(p, f.steps);
    if (why) { addToast(why, 'error'); return; }
    const open = f.steps.filter(s => s.status !== 'done');
    const list = open.map(s => `${s.title || KINDS[s.kind].label} ${qtyText(s) || 'not started'} (${STEP_STATUS[s.status].label})`).join(' · ');
    if (open.length && !await ask({ title: `${open.length} step${open.length === 1 ? ' is' : 's are'} not finished`, message: `${list}. Mark the pipeline done anyway? You can reopen it later.`, confirmLabel: 'Mark done anyway' })) return;
    if (await f.patchPipeline({ status: 'done' })) addToast(open.length ? `Pipeline marked done with ${open.length} step${open.length === 1 ? '' : 's'} unfinished` : 'Pipeline marked done', 'success');
  };
  const count = (k: string) => f.steps.filter(s => s.kind === k).reduce((t, s) => t + Number(s.qty_done || 0), 0);

  return (
    <div className="page-pad flow-canvas" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, fontFamily: T.sans, color: T.tx }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button type="button" onClick={onBack} style={S.btnGhost}>← Flow</button>
          {photo && <img src={photo} alt={p.sku ?? ''} style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: `1px solid ${T.bd}`, flexShrink: 0 }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: T.sora, fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ fontFamily: T.mono, color: T.tx3, fontSize: 12, marginRight: 6 }}>F-{p.flow_number}</span>{p.title}
            </div>
            <div style={{ fontSize: 11, color: T.tx3 }}>{[p.sku, p.pieces ? `${p.pieces} pcs` : null, p.sizes].filter(Boolean).join(' · ') || 'Tap the empty canvas to edit the pipeline details'}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 6, background: tint(ps.color, 0.1), color: ps.color, border: `1px solid ${tint(ps.color, 0.25)}`, fontSize: 11, fontWeight: 500 }}>{ps.label}</span>
          <button type="button" onClick={card} disabled={carding} style={{ ...S.btnGhost, pointerEvents: carding ? 'none' : 'auto', opacity: carding ? 0.5 : 1 }}>{carding ? 'Preparing…' : 'Flow card'}</button>
          {p.status === 'planning' && <button type="button" onClick={start} style={S.btnPrimary}>Start pipeline</button>}
          {p.status === 'running' && <button type="button" onClick={finish} style={S.btnSuccess}>Mark done</button>}
          {p.status === 'done' && <button type="button" onClick={async () => { if (await f.patchPipeline({ status: 'running' })) addToast('Pipeline reopened — it is running again', 'success'); }} style={S.btnGhost}>Reopen</button>}
        </div>
      </div>

      <div className="flow-layout" style={{ display: 'grid', gridTemplateColumns: '168px minmax(0, 1fr) 300px', gap: 10, alignItems: 'stretch', minHeight: 520 }}>
        <FlowPalette busy={f.busy} onAdd={async (kind, label) => { const nid = await f.addStepOf(kind, label); if (nid) setSel({ type: 'step', id: nid }); }} />
        <FlowBoard steps={f.steps} edges={f.edges} links={f.links} sel={sel} onSelect={setSel} onMove={f.moveStep} onConnect={f.connect} />
        <aside className="flow-inspector" aria-label="Details" style={{ background: T.glass1, border: `1px solid ${T.bd}`, borderRadius: 10, padding: 14, overflowY: 'auto', maxHeight: 'calc(100dvh - 210px)' }}>
          {step && <StepInspector step={step} pipeline={p} onLocal={patch => f.showStep(step.id, patch)} sku={p.sku} steps={f.steps} edges={f.edges} links={f.links} files={f.files} people={people} floor={floor} addToast={addToast}
            onPatch={patch => f.patchStep(step.id, patch)} onRemove={removeStep} onFiles={f.setFiles} onReload={f.load} />}
          {edge && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Connection</span>
              <span style={{ fontSize: 11, color: T.tx3 }}>{[edge.from_step, edge.to_step].map(sid => { const s = f.steps.find(x => x.id === sid); return s ? s.title || KINDS[s.kind].label : '?'; }).join(' → ')}</span>
              <div><label style={S.fLabel} htmlFor="fe-label">What moves along it</label>
                <input id="fe-label" key={edge.id} defaultValue={edge.label ?? ''} placeholder="e.g. 36 panels" onBlur={e => { const v = e.target.value.trim(); if (v !== (edge.label ?? '')) f.labelEdge(edge.id, v); }} style={S.fInput} /></div>
              <button type="button" onClick={removeEdge} title="Or press Delete on the keyboard" style={{ ...S.btnDanger, minHeight: 36 }}>Remove connection</button>
            </div>
          )}
          {!step && !edge && <PipelineInspector p={p} steps={f.steps} files={f.files} canDelete={canDelete} addToast={addToast}
            onPatch={f.patchPipeline} onFiles={f.setFiles} onSaveTemplate={f.saveTemplate} onDelete={removePipeline} onLinked={f.load} />}
        </aside>
      </div>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', background: T.glass1, border: `1px solid ${T.bd}`, borderRadius: 10, padding: '10px 14px', fontSize: 11, color: T.tx2 }}>
        <span style={{ ...S.fLabel, marginBottom: 0, fontSize: 10 }}>Pieces</span>
        {p.pieces ? <span>Planned <b style={{ fontFamily: T.mono, color: T.tx }}>{p.pieces}</b></span> : null}
        {(['cutting', 'jobwork', 'stitching', 'qc', 'stock'] as const).filter(k => f.steps.some(s => s.kind === k)).map(k => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: KINDS[k].color }} />{KINDS[k].label} <b style={{ fontFamily: T.mono, color: T.tx }}>{count(k).toLocaleString('en-IN')}</b>
          </span>
        ))}
        <span style={{ marginLeft: 'auto', color: T.tx3 }}>{f.files.length ? `${f.files.length} file${f.files.length === 1 ? '' : 's'} attached` : ''}</span>
      </div>
      <ConfirmModal {...modalProps} />
    </div>
  );
}
