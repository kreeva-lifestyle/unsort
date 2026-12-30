// What a Face ID prompt that did not pass tells the person (split out of faceId.ts, 30 Dec 2026). Worded for
// the device's own prompt, so a Windows PC is sent to the Windows Security window and Windows Settings instead
// of iOS, and never told to switch Face ID off and on again (My Profile has "Set up again" for that).
import { bioPrompt } from './bioPrompt';

export type FaceIdFailCode = 'not_enrolled' | 'cancelled' | 'timeout' | 'wrong_host' | 'unsupported' | 'mismatch' | 'aborted' | 'too_many' | 'exists' | 'busy' | 'failed';
/** unlock: the sign-in / lock screen. setup, resetup (Set up again, the earlier setup is kept if it fails) and
 *  test: My Profile, where the person is already signed in. */
export type FaceIdStep = 'unlock' | 'setup' | 'resetup' | 'test';

export const faceIdMessage = (code: FaceIdFailCode, step: FaceIdStep): string => {
  const { os, name } = bioPrompt();
  const win = os === 'windows', unlock = step === 'unlock', setup = step === 'setup' || step === 'resetup';
  switch (code) {
    case 'not_enrolled': return 'Face ID is not set up on this device.';
    case 'cancelled': return unlock ? 'Face ID didn’t complete. Tap to try again, or sign in with email.' : setup ? 'Face ID setup didn’t finish. Try again.' : 'Face ID didn’t pass. Try again.';
    case 'timeout':
      if (win) return unlock
        ? 'Windows Hello didn’t answer. Look for a Windows Security window (Alt+Tab or the taskbar), or sign in with email. If this keeps happening, restart the PC.'
        : `Windows Hello didn’t answer. Its window may have opened behind this one: press Alt+Tab or check the taskbar, then try again. If it never shows, restart the PC.${step === 'setup' ? ' Face ID stays off until this works.' : step === 'resetup' ? ' Your earlier Face ID setup still works.' : ''}`;
      return `${name} didn’t respond — ${unlock ? 'tap to ' : ''}try again. If it keeps happening, close the app fully and open it again.`;
    case 'wrong_host': return setup ? 'Face ID can’t be set up on this web address. Open DailyOffice from its usual address and try again.'
      : `Face ID is set up for a different web address. ${unlock ? 'Sign in with email, then set it up again in My Profile.' : 'Tap Set up again.'}`;
    case 'unsupported': return `${name} isn’t available on this device or browser.`;
    case 'mismatch': return `This passkey belongs to a different account.${unlock ? ' Sign in with email.' : ' Tap Set up again.'}`;
    case 'aborted': return unlock ? 'Face ID was interrupted. Tap to try again.' : 'Face ID was stopped. Try again.';
    case 'too_many': return 'Face ID is paused on this device after 3 tries that didn’t pass. Sign in with email — Face ID is offered again next time.';
    case 'exists':
      if (win) return 'A passkey for this account already exists in Windows but could not be read. Remove it in Windows Settings → Accounts → Passkeys, then try again.';
      if (os === 'mac') return 'A passkey for this account already exists on this Mac but could not be read. Remove it in System Settings → Passwords, then try again.';
      return 'A Face ID passkey already exists for this account but could not be read. Delete it in iOS Settings → Passwords and try again.';
    case 'busy': return win ? 'Windows Hello is still open from the last try. Close any Windows Security window (Alt+Tab), then try again — or reload this page.'
      : `${name} is still busy from the last try. Wait a moment and try again, or reload this page.`;
    case 'failed': return unlock ? 'Face ID verification failed. Sign in with email instead.' : setup ? 'Face ID setup didn’t complete. Try again.' : 'Face ID didn’t pass. Try again.';
  }
};
