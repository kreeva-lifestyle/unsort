// Why a Face ID prompt did not pass, in one Settings → Error Logs line (owner, 30 Dec 2026: Windows Hello never
// answered on a PC, and the log could only say "timeout"). Nothing personal: the browser's own error, timings,
// whether the page kept focus (a Windows Security window that opened behind the browser leaves it there), and
// whether a password manager extension has taken over the browser's passkey calls.
import { logSwallowed } from './errorLogger';
import { bioPrompt } from './bioPrompt';
import type { FaceIdStep } from './faceIdCopy';

declare const __APP_BUILD__: string;   // injected by vite define (build stamp)

/** Which attempt failed, the browser's error, who stopped the prompt and how focus moved while it waited. */
export type FaceIdDetail = { attempt?: 'pinned' | 'any' | 'create'; err?: string; stoppedBy?: 'deadline' | 'person'; focus?: string };

export const faceIdSupported = async (): Promise<boolean> => {
  try {
    if (!window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
};
/** faceIdSupported, or `fallback` when the browser has not said within `ms` (a password manager can hold it). */
export const supportedWithin = <F,>(ms: number, fallback: F): Promise<boolean | F> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<F>(resolve => { timer = setTimeout(() => resolve(fallback), ms); });
  return Promise.race([faceIdSupported(), late]).finally(() => clearTimeout(timer));
};

const isNative = (f: unknown): boolean => {
  try { return typeof f === 'function' && /\[native code\]/.test(Function.prototype.toString.call(f)); } catch { return false; }
};
/** The browser's passkey calls that a page script — almost always a password manager extension — has
 *  replaced. Its own window then answers in place of Windows Hello / Face ID, or nothing does. */
export const credsReplaced = (): string[] => {
  try {
    const out: string[] = [];
    const c = navigator.credentials as CredentialsContainer | undefined;
    const proto = typeof CredentialsContainer === 'undefined' ? null : CredentialsContainer.prototype;
    if (c && (!isNative(c.get) || (proto && c.get !== proto.get))) out.push('get');
    if (c && (!isNative(c.create) || (proto && c.create !== proto.create))) out.push('create');
    if (window.PublicKeyCredential && !isNative(PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable)) out.push('availability');
    return out;
  } catch { return []; }
};

/** How focus moved while a prompt waited: at the start, 3 seconds in and now, and how many times the window
 *  lost it. A Windows Security window that came to the front takes focus from the browser. */
export const watchFocus = () => {
  const has = () => { try { return document.hasFocus(); } catch { return true; } };
  const start = has(); let at3: boolean | null = null; let blurs = 0;
  const onBlur = () => { blurs++; };
  window.addEventListener('blur', onBlur);
  const timer = setTimeout(() => { at3 = has(); }, 3000);
  const word = (b: boolean | null) => (b === null ? '–' : b ? 'here' : 'away');
  return {
    summary: () => `focus ${word(start)}→${word(at3)}→${word(has())}, ${blurs} blur${blurs === 1 ? '' : 's'}`,
    stop: () => { clearTimeout(timer); window.removeEventListener('blur', onBlur); },
  };
};

// Who keeps a new passkey, from the AAGUID in its authenticator data (bytes 37–52 when the AT flag is set).
const AAGUIDS: Record<string, string> = {
  ea9b8d664d011d213ce4b6b48cb575d4: 'Google Password Manager',
  '08987058cadc4b81b6e130de50dcbe96': 'Windows Hello', '9ddd1817af5a4672a2b93e3dd95000a9': 'Windows Hello', '6028b017b1d44c02b4b3afcdafc96bb2': 'Windows Hello',
  fbfc3007154e4ecc8c0b6e020557d7bd: 'iCloud Keychain', dd4ec289e01d41c9bb8970fa845d4bf2: 'iCloud Keychain', adce000235bcc60a648b0b25f1f05503: 'Chrome on Mac',
  bada5566a7aa401fbd9645619a55120d: '1Password', d548826e79b4db40a3d811116f7e8349: 'Bitwarden', '531126d6e717415c93203d9aa6981239': 'Dashlane',
};
export const providerOf = (authData?: ArrayBuffer | null): string | undefined => {
  if (!authData || authData.byteLength < 53) return undefined;
  const b = new Uint8Array(authData);
  if (!(b[32] & 0x40)) return undefined;
  return AAGUIDS[Array.from(b.slice(37, 53), x => x.toString(16).padStart(2, '0')).join('')];
};

/** One Error Logs line for a prompt that did not pass. The parts that can change (focus, visibility) are read
 *  now; only the availability check is awaited, and for at most 1.5 seconds. */
export const logFaceIdFail = (step: FaceIdStep, code: string, startedAt: number, detail?: FaceIdDetail): void => {
  let standalone = false;
  try { standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true; } catch { /* old browser */ }
  const replaced = credsReplaced();
  const parts = [
    `${code} after ${((Date.now() - startedAt) / 1000).toFixed(1)} s`, bioPrompt().name,
    detail?.attempt && `${detail.attempt}${detail.err ? ` ${detail.err}` : ''}`,
    detail?.stoppedBy && `stopped by ${detail.stoppedBy === 'person' ? 'the person' : 'the deadline'}`,
    detail?.focus, `page ${document.visibilityState}`, standalone ? 'installed app' : 'browser tab',
    replaced.length ? `passkey calls replaced: ${replaced.join(', ')}` : '',
    typeof __APP_BUILD__ === 'string' ? `build ${__APP_BUILD__}` : '',
  ].filter(Boolean).join(' · ');
  void supportedWithin(1500, null).then(ok => logSwallowed(`Face ID ${step}`, `${parts} · platform prompt ${ok === null ? 'unknown' : ok ? 'available' : 'not available'}`));
};

/** The browser answered a prompt we had already stopped: how, and how long after. Only news is logged — an
 *  AbortError straight after our stop is the browser doing as asked; anything else says the prompt was stuck
 *  (or that the person found a hidden window and finished it too late). */
export const noteLate = (step: FaceIdStep) => (outcome: string, msAfter: number): void => {
  if (outcome === 'AbortError' && msAfter < 2000) return;
  logSwallowed(`Face ID ${step}`, `browser answered ${(msAfter / 1000).toFixed(1)} s after the prompt was stopped: ${outcome}`);
};
