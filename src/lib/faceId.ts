// Face ID / biometric unlock — device-local WebAuthn gate.
//
// Model: the user signs in with email/password once, then enrolls a PLATFORM
// authenticator credential (Face ID / Touch ID / Windows Hello). From then on,
// "sign out" and the 30-min inactivity timeout LOCK the app (the Supabase
// session stays on this device) instead of destroying the session. Unlocking
// runs navigator.credentials.get() with userVerification:'required' — the OS
// shows the Face ID prompt; the kept session is then re-validated once online
// (an offline unlock keeps the session and asks to retry — it never fails
// closed on a missing network, only on a rejected session).
//
// This is deliberately a device-local user-verification gate, not
// server-verified passkey auth: the credential never leaves the device, no
// assertion is sent anywhere, and email/password remains the only way to
// CREATE a session. What IS checked locally: the assertion's user handle must
// be the enrolled account, so another person's passkey on the same phone
// cannot open this session.
//
// Self-healing: iOS keeps the passkey in iCloud Keychain but this enrolment
// record in the app's own storage. When the two drift (enrolled in Safari
// then installed, passkey replaced, device restore), a pinned lookup fails
// and we retry once with a discoverable-credential prompt and re-pin the id
// that answers. Three failed prompts in a row hand the user to email login.
// Records: faceIdStore.ts · words: faceIdCopy.ts · Error Logs lines: faceIdDiag.ts.

import { untilAbort } from './untilAbort';
import { getFaceIdEnrollment, saveEnrollment, getFaceIdFails, bumpFaceIdFails, clearFaceIdFails, bumpFaceIdNoAnswer, clearFaceIdNoAnswer, FACE_ID_MAX_FAILS } from './faceIdStore';
import { faceIdMessage, type FaceIdFailCode, type FaceIdStep } from './faceIdCopy';
import { providerOf, noteLate, watchFocus, type FaceIdDetail } from './faceIdDiag';
export { FACE_ID_MAX_FAILS, getFaceIdEnrollment, isFaceIdEnrolledFor, hasStoredSession, getFaceIdFails, clearFaceIdFails, getFaceIdNoAnswer, faceIdOffered, disableFaceId, lockApp, unlockApp, isAppLocked, type FaceIdEnrollment } from './faceIdStore';
export { faceIdSupported, logFaceIdFail } from './faceIdDiag';
export type { FaceIdFailCode } from './faceIdCopy';

// Our own deadline on every OS prompt. The WebAuthn `timeout` is only a
// hint, and a home-screen web app on iOS can leave create()/get() pending
// for good when the passkey sheet never comes up — the button then read
// "Waiting for Face ID…" with no way out. Past this, the call is aborted
// and reported as a timeout the user can retry or cancel.
export const FACE_ID_PROMPT_MS = 45_000;

export type FaceIdResult = { ok: true } | { ok: false; code: FaceIdFailCode; error: string; detail?: FaceIdDetail };
const fail = (code: FaceIdFailCode, step: FaceIdStep, detail?: FaceIdDetail): FaceIdResult => ({ ok: false, code, error: faceIdMessage(code, step), detail });

const b64url = (buf: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string): Uint8Array | null => {
  try {
    const pad = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch { return null; }
};
const randomChallenge = () => crypto.getRandomValues(new Uint8Array(32));
const decodeHandle = (buf: ArrayBuffer | null | undefined): string | null => (buf ? new TextDecoder().decode(buf) : null);
const errText = (e: unknown): string => { const x = e as { name?: string; message?: string }; return `${x?.name || 'Error'}: ${String(x?.message || '').slice(0, 140)}`; };

const getAssertion = (allow: Uint8Array[] | null, signal: AbortSignal, onLate?: (outcome: string, msAfter: number) => void) =>
  untilAbort(navigator.credentials.get({
    publicKey: {
      challenge: randomChallenge(),
      allowCredentials: (allow || []).map(id => ({ type: 'public-key' as const, id: id.buffer as ArrayBuffer, transports: ['internal' as AuthenticatorTransport] })),
      userVerification: 'required',
      timeout: 60000,
    },
    signal,
  }) as Promise<PublicKeyCredential | null>, signal, onLate);

/** One AbortSignal for a prompt: the caller's signal (a Cancel tap) or our deadline, whichever fires first,
 *  plus how focus moved while it waited. `why()` describes a failed attempt for the Error Logs line. */
const prompt = (outer: AbortSignal | undefined, ms: number) => {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  const onOuter = () => ctrl.abort();
  if (outer) { if (outer.aborted) ctrl.abort(); else outer.addEventListener('abort', onOuter, { once: true }); }
  const focus = watchFocus();
  return {
    signal: ctrl.signal, timedOut: () => timedOut,
    why: (attempt: FaceIdDetail['attempt'], e?: unknown): FaceIdDetail => ({ attempt, err: e === undefined ? undefined : errText(e), stoppedBy: timedOut ? 'deadline' : outer?.aborted ? 'person' : undefined, focus: focus.summary() }),
    done: () => { clearTimeout(timer); outer?.removeEventListener('abort', onOuter); focus.stop(); },
  };
};

const classify = (err: unknown, startedAt: number, timedOut = false): FaceIdFailCode => {
  const name = (err as { name?: string })?.name || '';
  if (name === 'AbortError') return timedOut ? 'timeout' : 'aborted';
  if (name === 'SecurityError') return 'wrong_host';
  if (name === 'NotSupportedError') return 'unsupported';
  if (name === 'OperationError') return 'busy';   // Chromium: "A request is already pending."
  if (name === 'NotAllowedError') return Date.now() - startedAt > 55_000 ? 'timeout' : 'cancelled';
  return 'failed';
};

export const enrollFaceId = async (user: { id: string; email?: string | null; full_name?: string | null }, outer?: AbortSignal, deadlineMs = FACE_ID_PROMPT_MS): Promise<FaceIdResult> => {
  const record = (rawId: ArrayBuffer, provider?: string): FaceIdResult => {
    if (!saveEnrollment({ credId: b64url(rawId), userId: user.id, email: user.email || '', enrolledAt: new Date().toISOString(), provider, rpId: window.location.hostname }))
      return { ok: false, code: 'failed', error: 'Could not save the Face ID setup on this device (storage blocked).' };
    clearFaceIdFails(); clearFaceIdNoAnswer();
    return { ok: true };
  };
  // Set up again (an enrolment for this account exists): a failure keeps it, and the words say so.
  const step: FaceIdStep = getFaceIdEnrollment()?.userId === user.id ? 'resetup' : 'setup';
  const startedAt = Date.now();
  const p = prompt(outer, deadlineMs);
  const { signal } = p;
  try {
    const cred = await untilAbort(navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: { name: 'DailyOffice', id: window.location.hostname },
        user: { id: new TextEncoder().encode(user.id), name: user.email || 'user', displayName: user.full_name || user.email || 'DailyOffice user' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        // residentKey 'required': the passkey is discoverable, so a lost or
        // stale credential id can be recovered with an empty allow-list.
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'required' },
        timeout: 60000,
        attestation: 'none',
      },
      signal,
    }) as Promise<PublicKeyCredential | null>, signal, noteLate(step));
    if (!cred) return fail('cancelled', step, p.why('create'));
    let provider: string | undefined;
    try { provider = providerOf((cred.response as AuthenticatorAttestationResponse).getAuthenticatorData?.()); } catch { /* older browser */ }
    return record(cred.rawId, provider);
  } catch (e: unknown) {
    if ((e as { name?: string })?.name === 'InvalidStateError') {
      // A passkey for this account already exists on the authenticator (made
      // in Safari, or before a reinstall). Ask it to answer once and pin the
      // id it returns — never store an empty id.
      try {
        const a = await getAssertion([], signal, noteLate(step));
        const handle = decodeHandle((a?.response as AuthenticatorAssertionResponse | undefined)?.userHandle);
        if (a && handle === user.id) return record(a.rawId);
        return fail('exists', step, p.why('any'));
      } catch (e2: unknown) {
        const c = classify(e2, startedAt, p.timedOut());
        return fail(c === 'timeout' || c === 'aborted' || c === 'busy' ? c : 'exists', step, p.why('any', e2));
      }
    }
    return fail(classify(e, startedAt, p.timedOut()), step, p.why('create', e));
  } finally { p.done(); }
};

// One OS prompt. Pinned credential first; if the platform cannot find it
// (stale id) retry once with a discoverable prompt and re-pin. The assertion's
// user handle must be the enrolled account. `count: false` is My Profile's
// Test: a prompt that does not pass is not counted toward the pause, and the
// pause itself does not apply.
export const verifyFaceId = async (outer?: AbortSignal, deadlineMs = FACE_ID_PROMPT_MS, count = true): Promise<FaceIdResult> => {
  const step: FaceIdStep = count ? 'unlock' : 'test';
  const e = getFaceIdEnrollment();
  if (!e) return fail('not_enrolled', step);
  if (count && getFaceIdFails() >= FACE_ID_MAX_FAILS) return fail('too_many', step);
  const pinned = fromB64url(e.credId);
  const startedAt = Date.now();
  const p = prompt(outer, deadlineMs);
  const late = noteLate(step);
  // A prompt that never answered, was stopped, or met an earlier one still open is not the person's fault.
  // The no-answer count is of prompts IN A ROW that never answered: any prompt that did answer resets it.
  const lost = (code: FaceIdFailCode, detail: FaceIdDetail): FaceIdResult => {
    if (code === 'timeout') bumpFaceIdNoAnswer();
    else if (code !== 'aborted' && code !== 'busy') clearFaceIdNoAnswer();
    if (!count || code === 'aborted' || code === 'timeout' || code === 'busy') return fail(code, step, detail);
    return fail(bumpFaceIdFails() >= FACE_ID_MAX_FAILS ? 'too_many' : code, step, detail);
  };
  let assertion: PublicKeyCredential | null = null;
  let attempt: 'pinned' | 'any' = pinned ? 'pinned' : 'any';
  try {
    assertion = await getAssertion(pinned ? [pinned] : [], p.signal, late);
  } catch (err: unknown) {
    const code = classify(err, startedAt, p.timedOut());
    if (code !== 'cancelled' || !pinned) return lost(code, p.why(attempt, err));
    attempt = 'any';
    try { assertion = await getAssertion([], p.signal, late); }
    catch (err2: unknown) { return lost(classify(err2, startedAt, p.timedOut()), p.why(attempt, err2)); }
  } finally { p.done(); }
  if (!assertion) return lost('failed', p.why(attempt));
  const handle = decodeHandle((assertion.response as AuthenticatorAssertionResponse).userHandle);
  if (handle && handle !== e.userId) return lost('mismatch', p.why(attempt));
  const answered = b64url(assertion.rawId);
  if (answered !== e.credId) saveEnrollment({ ...e, credId: answered, provider: undefined });   // another passkey answered: its keeper is unknown
  clearFaceIdFails(); clearFaceIdNoAnswer();
  return { ok: true };
};
