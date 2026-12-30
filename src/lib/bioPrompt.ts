// The device's own name for the Face ID prompt (owner, 30 Dec 2026: a Windows PC sat on "Waiting for Face ID…").

/** What the device calls its prompt, and where to look for it, for the waiting state of the button. The
 *  feature keeps its name (Face ID); on a computer the prompt is the system's own window. */
export const bioPrompt = (): { name: string; hint: string | null } => {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const ipad = /Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  if (/Windows/.test(ua)) return { name: 'Windows Hello', hint: 'Use your face, fingerprint or PIN in the Windows Security window. If you can’t see it, it may be behind this window — check the taskbar.' };
  if (/Macintosh/.test(ua) && !ipad) return { name: 'Touch ID', hint: 'Use Touch ID or your Mac password in the window that opens.' };
  return { name: 'Face ID', hint: null };
};
