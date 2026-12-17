// Flow → "Floor setup" (canvas boards "Admin: Flow people", "Admin: change
// the work order", "Admin: which pieces are cut and stitched"). Three things
// admin sets for the floor screens, and a way to look at those screens as
// each person sees them. Nothing here changes a pipeline.
import { Suspense, useState } from 'react';
import { T, S } from '../../../lib/theme';
import { retryImport } from '../../../lib/retryImport';
import { useBackClose } from '../../../hooks/useBackClose';
import FlowPeople from './FlowPeople';
import WorkOrder from './WorkOrder';
import WorkRules from './WorkRules';

const FloorApp = retryImport(() => import('../floor/FloorApp'));
type Tab = 'people' | 'order' | 'rules';
const TABS: [Tab, string][] = [['people', 'Flow people'], ['order', 'Work order'], ['rules', 'Work rules']];
export type Toast = (m: string, t?: string) => void;

export default function FlowSetup({ onBack, addToast }: { onBack: () => void; addToast: Toast }) {
  const [tab, setTab] = useState<Tab>('people');
  const [preview, setPreview] = useState(false);
  useBackClose(preview, () => setPreview(false));
  return (
    <div className="page-pad" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, fontFamily: T.sans, color: T.tx, maxWidth: 760 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" onClick={onBack} style={{ ...S.btnGhost, minHeight: 44 }}>← Flow</button>
        <span style={{ fontFamily: T.sora, fontSize: 15, fontWeight: 700 }}>Floor setup</span>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={() => setPreview(true)} style={{ ...S.btnGhost, minHeight: 44 }}>See the floor screens</button>
      </div>
      <div role="tablist" aria-label="Floor setup" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            style={{ ...S.btnGhost, minHeight: 44, ...(tab === id ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) }}>{label}</button>
        ))}
      </div>
      {tab === 'people' && <FlowPeople addToast={addToast} />}
      {tab === 'order' && <WorkOrder addToast={addToast} />}
      {tab === 'rules' && <WorkRules addToast={addToast} />}
      {preview && <Suspense fallback={null}><FloorApp onExit={() => setPreview(false)} exitLabel="← Back to Flow" remember={false} /></Suspense>}
    </div>
  );
}
