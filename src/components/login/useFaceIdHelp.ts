// The one help line under a Face ID button, on the sign-in card and in My Profile (owner, 30 Dec 2026: a
// Windows PC waited on a Windows Security window nobody could see). Before the tap it says when the device
// reports no prompt at all; while the prompt waits it says where to find it, and 3 seconds in, if the page
// still has focus (so no window came to the front), that it is most likely behind the browser. While a prompt
// waits, a second line (`ext`) names a password manager extension that has taken over passkeys: its own
// window may answer instead — or it may pass the call on to Windows Hello, so the first line stays.
import { useEffect, useState } from 'react';
import { bioPrompt } from '../../lib/bioPrompt';
import { supportedWithin, credsReplaced } from '../../lib/faceIdDiag';

export const EXTENSION_LINE = 'A password manager extension (Bitwarden, 1Password or similar) is handling passkeys on this page. Look for its window, or turn off its passkey setting for this site.';

export function useFaceIdHelp(waiting: boolean, where: 'signin' | 'profile' = 'signin'): { line: string | null; ext: string | null; supported: boolean | null } {
  const bio = bioPrompt();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(false);
  // No answer within 3 seconds counts as "yes": let the person try rather than hide the button.
  useEffect(() => { let alive = true; void supportedWithin(3000, true).then(ok => { if (alive) setSupported(ok); }); return () => { alive = false; }; }, []);
  useEffect(() => {
    setHidden(false);
    if (!waiting || !bio.hidden) return;
    let blurred = false;
    const onBlur = () => { blurred = true; setHidden(false); };
    window.addEventListener('blur', onBlur);
    const timer = setTimeout(() => { if (!blurred && document.hasFocus()) setHidden(true); }, 3000);
    return () => { clearTimeout(timer); window.removeEventListener('blur', onBlur); };
  }, [waiting, bio.hidden]);
  const line = waiting ? (hidden ? bio.hidden : bio.hint) : supported === false ? (where === 'profile' ? bio.offHere : bio.off) : null;
  return { line, ext: waiting && credsReplaced().length ? EXTENSION_LINE : null, supported };
}
