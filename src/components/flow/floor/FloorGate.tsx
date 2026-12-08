// What a Flow floor sign-in (phone number + PIN) gets instead of the app: the
// floor screens, and nothing else from DailyOffice. Such a sign-in has no
// profile, so nothing here waits for one. Logging out asks first — coming
// back in means typing the number and the PIN again.
import { useAuth } from '../../../hooks/useAuth';
import { useViewportRestore } from '../../../hooks/useViewportRestore';
import ConfirmModal, { useConfirm } from '../../ui/ConfirmModal';
import OfflineBar from '../../ui/OfflineBar';
import FloorApp from './FloorApp';

export default function FloorGate() {
  const { signOut } = useAuth();
  const { ask, modalProps } = useConfirm();
  useViewportRestore();
  const logOut = async () => {
    if (await ask({ title: 'लॉग आउट करें? · Log out?', message: 'वापस आने के लिए मोबाइल नंबर और पिन फिर डालना होगा। · To come back in you type your phone number and PIN again.', confirmLabel: 'लॉग आउट · Log out', danger: true })) await signOut();
  };
  return (<>
    {/* The opening splash waits for the app's header; these screens have none, so this tells it to fade at once (lib/launch.ts). */}
    <div data-launch-end="" hidden />
    <FloorApp onExit={() => void logOut()} exitLabel="लॉग आउट · Log out" remember own />
    <ConfirmModal {...modalProps} />
    <OfflineBar />
  </>);
}
