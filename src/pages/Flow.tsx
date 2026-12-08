// Flow (owner's ask, 2026-11-02): production pipelines on a canvas — the list
// of pipelines, or one pipeline's canvas. "Floor setup" (owner, 8 Dec 2026)
// is where admin sets the Flow people, the work order and the work rules for
// the floor screens. Device Back closes whichever is open.
import { Suspense, useState } from 'react';
import FlowList from '../components/flow/FlowList';
import FlowCanvas from '../components/flow/FlowCanvas';
import { useNotifications } from '../hooks/useNotifications';
import { useBackClose } from '../hooks/useBackClose';
import { retryImport } from '../lib/retryImport';

const FlowSetup = retryImport(() => import('../components/flow/setup/FlowSetup'));

export default function Flow({ active }: { active: boolean }) {
  const { addToast } = useNotifications();
  const [openId, setOpenId] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  useBackClose(!!openId, () => setOpenId(null));
  useBackClose(setup, () => setSetup(false));
  if (setup) return <Suspense fallback={<div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>}><FlowSetup onBack={() => setSetup(false)} addToast={addToast} /></Suspense>;
  if (openId) return <FlowCanvas id={openId} active={active} onBack={() => setOpenId(null)} addToast={addToast} />;
  return <FlowList active={active && !openId} onOpen={setOpenId} onSetup={() => setSetup(true)} addToast={addToast} />;
}
