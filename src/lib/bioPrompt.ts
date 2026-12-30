// The device's own name for the Face ID prompt (owner, 30 Dec 2026: a Windows PC sat on "Waiting for Face ID…").

/** What the device calls its prompt, where to look for it while the button waits, and what to say when the
 *  device reports no such prompt at all (`off`). The feature keeps its name (Face ID); on a computer the prompt
 *  is the system's own window. */
export const bioPrompt = (): { name: string; hint: string | null; off: string } => {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const ipad = /Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  if (/Windows/.test(ua)) return { name: 'Windows Hello', hint: 'Use your face, fingerprint or PIN in the Windows Security window. If you can’t see it, it may be behind this window — check the taskbar.', off: 'This PC says Windows Hello isn’t available to the browser right now, so Face ID may not open. If nothing appears, sign in with email and check Windows Settings → Accounts → Sign-in options.' };
  if (/Macintosh/.test(ua) && !ipad) return { name: 'Touch ID', hint: 'Use Touch ID or your Mac password in the window that opens.', off: 'This Mac says Touch ID isn’t available to the browser right now. If nothing appears, sign in with email.' };
  return { name: 'Face ID', hint: null, off: 'This device says Face ID isn’t available right now. If nothing appears, sign in with email.' };
};
