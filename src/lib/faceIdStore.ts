// Face ID's records on this device (split out of faceId.ts, 30 Dec 2026): the enrolment, the lock flag, the
// count of prompts that did not pass, and the count of prompts in a row that never answered at all.

const CRED_KEY = 'doFaceIdCred';
const LOCK_KEY = 'doAppLocked';
const FAILS_KEY = 'doFaceIdFails';
const NO_ANSWER_KEY = 'doFaceIdNoAnswer';
export const FACE_ID_MAX_FAILS = 3;

/** `provider` (who keeps the passkey: Windows Hello, Google Password Manager…) and `rpId` (the web address it
 *  belongs to) are noted from 30 Dec 2026 on, for the Face ID card and the error log; older records lack them. */
export type FaceIdEnrollment = { credId: string; userId: string; email: string; enrolledAt: string; provider?: string; rpId?: string };

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string): boolean => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const drop = (...keys: string[]): boolean => { try { keys.forEach(k => localStorage.removeItem(k)); return true; } catch { return false; } };

export const getFaceIdEnrollment = (): FaceIdEnrollment | null => {
  try {
    const raw = read(CRED_KEY);
    if (!raw) return null;
    const e = JSON.parse(raw);
    return e && typeof e.userId === 'string' && e.userId && typeof e.credId === 'string' && e.credId ? e as FaceIdEnrollment : null;
  } catch { return null; }
};
export const saveEnrollment = (e: FaceIdEnrollment): boolean => write(CRED_KEY, JSON.stringify(e));

/** Enrolled for THIS user. No user id → false (never "anyone's"). */
export const isFaceIdEnrolledFor = (userId?: string | null): boolean => {
  if (!userId) return false;
  const e = getFaceIdEnrollment();
  return !!e && e.userId === userId;
};

/** A Supabase session is kept on this device (the thing Face ID unlocks). */
export const hasStoredSession = (): boolean => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const v = localStorage.getItem(k);
        if (v && v !== 'null' && JSON.parse(v)?.refresh_token) return true;
      }
    }
  } catch { /* private mode / parse error */ }
  return false;
};

export const getFaceIdFails = (): number => Number(read(FAILS_KEY)) || 0;
export const clearFaceIdFails = () => { drop(FAILS_KEY); };
export const bumpFaceIdFails = (): number => { const n = getFaceIdFails() + 1; write(FAILS_KEY, String(n)); return n; };

/** Prompts in a row that never answered before our deadline (a Windows Security window nobody could see, owner
 *  30 Dec 2026). From two on, the sign-in page opens on email and says why; a prompt that passes resets it. */
export const getFaceIdNoAnswer = (): number => Number(read(NO_ANSWER_KEY)) || 0;
export const bumpFaceIdNoAnswer = () => { write(NO_ANSWER_KEY, String(getFaceIdNoAnswer() + 1)); };
export const clearFaceIdNoAnswer = () => { drop(NO_ANSWER_KEY); };

/** Offer the Face ID button only when it can actually work: an enrolment, a kept session, and fewer than the
 *  maximum failed prompts (past that every tap answered "too many" — email sign-in clears the count). */
export const faceIdOffered = (): boolean => !!getFaceIdEnrollment() && hasStoredSession() && getFaceIdFails() < FACE_ID_MAX_FAILS;

/** Returns true when the enrolment was actually removed. */
export const disableFaceId = (): boolean => drop(CRED_KEY, LOCK_KEY, FAILS_KEY, NO_ANSWER_KEY);

export const lockApp = (): boolean => write(LOCK_KEY, '1');
export const unlockApp = () => { drop(LOCK_KEY); };
export const isAppLocked = (): boolean => read(LOCK_KEY) === '1';
