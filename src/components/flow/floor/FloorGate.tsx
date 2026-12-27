// What a Flow floor sign-in (phone number + PIN) gets instead of the app: the
// floor screens, and nothing else from DailyOffice. The phone holds a pass,
// not an account, so nothing here waits for a profile or a session. Logging
// out asks first — coming back in means typing the number and the PIN again.
import { useViewportRestore } from '../../../hooks/useViewportRestore';
import ConfirmModal, { useConfirm } from '../../ui/ConfirmModal';
import OfflineBar from '../../ui/OfflineBar';
import FloorApp from './FloorApp';
import { floorSignOut } from './floorApi';
import { useButtonHaptics } from '../../../hooks/useButtonHaptics';

export default function FloorGate({ pass }: { pass: string }) {
  const { ask, modalProps } = useConfirm();
  useViewportRestore();
  useButtonHaptics({ always: true }); // a light tap on every press, as in the rest of DailyWork
  const logOut = async () => {
    if (await ask({ title: 'लॉग आउट करें? · Log out?', message: 'वापस आने के लिए मोबाइल नंबर और पिन फिर डालना होगा। · To come back in you type your phone number and PIN again.', confirmLabel: 'लॉग आउट · Log out', danger: true })) await floorSignOut(pass);
  };
  return (<>
    {/* The opening splash waits for the app's header; these screens have none, so this tells it to fade at once (lib/launch.ts). */}
    <div data-launch-end="" hidden />
    <FloorApp onExit={() => void logOut()} exitLabel="लॉग आउट · Log out" remember pass={pass} />
    <ConfirmModal {...modalProps} />
    <OfflineBar />
  </>);
}
