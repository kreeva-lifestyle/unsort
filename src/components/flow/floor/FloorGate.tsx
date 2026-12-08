// What a Flow floor login gets instead of the app: the floor screens, and
// nothing else from DailyOffice. While the profile is still loading (or could
// not load) it shows that plainly, with a way to try again. Logging the phone
// out asks first — a stray tap would lock the whole floor out until someone
// types the email and password again.
import { T, S } from '../../../lib/theme';
import { useAuth } from '../../../hooks/useAuth';
import { useViewportRestore } from '../../../hooks/useViewportRestore';
import ConfirmModal, { useConfirm } from '../../ui/ConfirmModal';
import OfflineBar from '../../ui/OfflineBar';
import FloorApp from './FloorApp';

export default function FloorGate() {
  const { profile, profileError, reloadProfile, signOut } = useAuth();
  const { ask, modalProps } = useConfirm();
  useViewportRestore();
  const logOut = async () => {
    if (await ask({ title: 'Log this phone out?', message: 'Nobody on the floor can use Flow on this phone until the email and password are typed in again.', confirmLabel: 'Log out', danger: true })) await signOut();
  };
  return (<>
    {/* The opening splash waits for the app's header; these screens have none, so this tells it to fade at once (lib/launch.ts). */}
    <div data-launch-end="" hidden />
    {profile
      ? <FloorApp onExit={() => void logOut()} exitLabel="Log this phone out" remember />
      : <div style={{ position: 'fixed', inset: 0, background: T.bg, color: T.tx2, fontFamily: T.sans, fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
          {profileError
            ? <>Could not open Flow. Check the internet and try again.
                <button type="button" onClick={() => { void reloadProfile(); }} style={{ ...S.btnPrimary, minHeight: 44 }}>Try again</button>
                <button type="button" onClick={() => void logOut()} style={{ ...S.btnGhost, minHeight: 44 }}>Log this phone out</button></>
            : <><div className="spinner" />Opening Flow…</>}
        </div>}
    <ConfirmModal {...modalProps} />
    <OfflineBar />
  </>);
}
