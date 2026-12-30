// The device's own name for the Face ID prompt (owner, 30 Dec 2026: a Windows PC sat on "Waiting for Face ID…").

/** What the device calls its prompt (`name`), how to name the device (`device`), where to look for the prompt
 *  while the button waits (`hint`), the stronger line once the page still has focus after 3 seconds — the
 *  Windows Security window then most likely opened behind the browser (`hidden`, Windows only) — and what to
 *  say when the device reports no such prompt at all (`off` on the sign-in page, `offHere` in My Profile, where
 *  the person is already signed in). The feature keeps its name (Face ID); on a computer the prompt is the
 *  system's own window. */
export type BioPrompt = { os: 'windows' | 'mac' | 'other'; name: string; device: string; hint: string | null; hidden: string | null; off: string; offHere: string };

export const bioPrompt = (): BioPrompt => {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const ipad = /Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  if (/Windows/.test(ua)) return {
    os: 'windows', name: 'Windows Hello', device: 'this PC',
    hint: 'Use your face, fingerprint or PIN in the Windows Security window. If you can’t see it, it may be behind this window — check the taskbar.',
    hidden: 'The Windows Security window hasn’t come to the front. It may be behind this window: press Alt+Tab, or click Windows Security on the taskbar (it may be flashing), or look on your other screen.',
    off: 'This PC says Windows Hello isn’t available to the browser right now, so Face ID may not open. If nothing appears, sign in with email and check Windows Settings → Accounts → Sign-in options.',
    offHere: 'This PC says Windows Hello isn’t available to the browser right now, so Face ID may not open. Check Windows Settings → Accounts → Sign-in options.',
  };
  if (/Macintosh/.test(ua) && !ipad) return {
    os: 'mac', name: 'Touch ID', device: 'this Mac', hint: 'Use Touch ID or your Mac password in the window that opens.', hidden: null,
    off: 'This Mac says Touch ID isn’t available to the browser right now. If nothing appears, sign in with email.',
    offHere: 'This Mac says Touch ID isn’t available to the browser right now, so Face ID may not open.',
  };
  return { os: 'other', name: 'Face ID', device: 'this device', hint: null, hidden: null, off: 'This device says Face ID isn’t available right now. If nothing appears, sign in with email.', offHere: 'This device says Face ID isn’t available right now, so it may not open.' };
};
