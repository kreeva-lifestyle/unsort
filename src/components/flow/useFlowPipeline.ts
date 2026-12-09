// State and writes for one open Flow pipeline. Every change shows at once
// (optimistic) and is saved straight away; a failed save says why and reloads
// the pipeline so the screen never shows something the database does not have.
// A step linked to a PO / job work takes its "done" from the order itself
// (received, or pieces back OK) and turns Done when the order is closed —
// nobody types those numbers twice.
import { useCallback, useEffect, useState } from 'react';
import { friendlyError } from '../../lib/friendlyError';
import { logSwallowed } from '../../lib/errorLogger';
import * as db from './flowData';
import { KINDS, freeSpot } from './flowModel';
import { stepDoneBlock, joinBlock } from './flowRules';
import type { FlowPipeline, FlowStep, FlowEdge, FlowAttachment, FlowKind } from '../../types/flow';

// The order's own numbers onto its linked step: Done is what has arrived, who
// does it is the order's vendor, and
// the status is Done once the order is received, In progress until then (owner,
// 9 Dec 2026: "automatic and not human inference"). The database keeps both by
// itself the moment an order changes (flow_step_link_guard); this is the same
// rule for the screen, and it saves a step the database has not caught up on
// (a failed save is logged; the screen still shows the order's truth).
// The purchase order comes first: a job work step whose order is received
// waits as In progress while a purchase order of the pipeline is still open.
function syncFromOrders(steps: FlowStep[], links: Record<string, db.LinkInfo>): FlowStep[] {
  const poOpen = steps.some(s => s.kind === 'po' && !(s.po_id && links[s.po_id] ? links[s.po_id].complete : s.status === 'done'));
  return steps.map(s => {
    const l = links[s.po_id || s.jobwork_order_id || ''];
    if (!l) return s;
    const patch: Partial<FlowStep> = {};
    if (l.got != null && Number(s.qty_done) !== l.got) patch.qty_done = l.got;
    const status = l.complete && !(s.kind === 'jobwork' && poOpen && s.status !== 'done') ? 'done' : 'active';
    if (s.status !== status) patch.status = status;
    if (l.vendor && s.assignee !== l.vendor) patch.assignee = l.vendor;   // who does it = the order's vendor
    if (!Object.keys(patch).length) return s;
    db.updateStep(s.id, patch).catch(e => logSwallowed('flow: sync step from linked order', e));
    return { ...s, ...patch };
  });
}

export function useFlowPipeline(id: string, addToast: (m: string, t?: string) => void) {
  const [pipeline, setPipeline] = useState<FlowPipeline | null>(null);
  const [steps, setSteps] = useState<FlowStep[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [files, setFiles] = useState<FlowAttachment[]>([]);
  const [links, setLinks] = useState<Record<string, db.LinkInfo>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await db.loadPipeline(id);
      setPipeline(r.pipeline); setEdges(r.edges); setFiles(r.files); setError('');
      const l = await db.loadLinks(r.steps);
      setLinks(l);
      setSteps(syncFromOrders(r.steps, l));
    } catch (e) { setError(friendlyError(e)); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const fail = (e: unknown) => { addToast(friendlyError(e), 'error'); load(); };

  /** Saves a change to a step; false when the save was refused (the screen is then read again). */
  const patchStep = async (sid: string, patch: Partial<FlowStep>): Promise<boolean> => {
    // The purchase order comes first: Done by hand is refused while one is open; Done from a count waits as In progress.
    const cur = steps.find(s => s.id === sid), wait = cur && patch.status === 'done' ? stepDoneBlock(cur, steps) : '';
    if (wait && Object.keys(patch).length === 1) { addToast(wait, 'error'); return false; }
    if (wait) patch = { ...patch, status: 'active' };
    const next = steps.map(s => (s.id === sid ? { ...s, ...patch } : s));
    setSteps(next);
    try {
      await db.updateStep(sid, patch);
      // A link can finish a purchase order step, and the database then finishes the steps that waited for it: read it all.
      if ('po_id' in patch || 'jobwork_order_id' in patch) await load();
      return true;
    } catch (e) { fail(e); return false; }
  };
  const moveStep = (sid: string, x: number, y: number) => patchStep(sid, { x, y });
  /** Show on screen what the database already did to a step (no save). */
  const showStep = (sid: string, patch: Partial<FlowStep>) => setSteps(prev => prev.map(s => {
    if (s.id !== sid) return s;
    return { ...s, ...patch, ...(patch.status === 'done' && stepDoneBlock(s, prev) ? { status: 'active' as const } : {}) };   // as the database keeps it
  }));

  const addStepOf = async (kind: FlowKind, label: string): Promise<string | null> => {
    if (busy) return null;
    setBusy(true);
    try {
      const at = freeSpot(steps);
      const s = await db.addStep(id, kind, label, at.x, at.y, KINDS[kind].unit);
      setSteps(prev => [...prev, s]);
      return s.id;
    } catch (e) { fail(e); return null; } finally { setBusy(false); }
  };
  const removeStep = async (sid: string) => {
    setSteps(prev => prev.filter(s => s.id !== sid));
    setEdges(prev => prev.filter(e => e.from_step !== sid && e.to_step !== sid));
    try { await db.deleteStep(sid); addToast('Step removed', 'success'); } catch (e) { fail(e); }
  };

  const connect = async (from: string, to: string) => {
    if (edges.some(e => e.from_step === from && e.to_step === to)) { addToast('These two steps are already joined', 'error'); return; }
    const a = steps.find(s => s.id === from), b = steps.find(s => s.id === to), why = a && b ? joinBlock(a, b) : '';
    if (why) { addToast(why, 'error'); return; }
    try { const e = await db.addEdge(id, from, to); setEdges(prev => [...prev, e]); } catch (e) { fail(e); }
  };
  const labelEdge = async (eid: string, label: string) => {
    setEdges(prev => prev.map(e => (e.id === eid ? { ...e, label: label || null } : e)));
    try { await db.updateEdge(eid, label || null); } catch (e) { fail(e); }
  };
  const removeEdge = async (eid: string) => {
    setEdges(prev => prev.filter(e => e.id !== eid));
    try { await db.deleteEdge(eid); } catch (e) { fail(e); }
  };

  /** Saves a change to the pipeline; false when the save was refused (the database checks Start and Done itself). */
  const patchPipeline = async (patch: Partial<FlowPipeline>): Promise<boolean> => {
    setPipeline(p => (p ? { ...p, ...patch } : p));
    try { await db.updatePipeline(id, patch); return true; } catch (e) { fail(e); return false; }
  };
  const saveTemplate = async (name: string) => {
    try { await db.saveTemplate(name, steps, edges); addToast(`Template "${name.trim()}" saved`, 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); }
  };

  return { pipeline, steps, edges, files, setFiles, links, error, busy, load, patchStep, showStep, moveStep, addStepOf, removeStep, connect, labelEdge, removeEdge, patchPipeline, saveTemplate };
}
