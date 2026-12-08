// The Flow floor sign-in kept on this phone. A floor person signs in with a
// phone number and a PIN and gets a pass — never a database account, so the
// phone stays signed out of everything else and can only knock on the floor's
// own door (floorApi.ts). The pass stays here until Log out; the server stops
// honouring it after a new PIN or five newer sign-ins on the same number.
// The phone also remembers that it was last used this way: the sign-in page
// then opens on phone + PIN. Kept tiny: App.tsx loads it on every start.
import { useSyncExternalStore } from 'react';

const PASS = 'do.floor.pass';
const DEVICE = 'do.floor.device';
const ENDED = 'do.floor.ended';
export interface FloorSession { token: string; phone: string }

const read = (): FloorSession | null => {
  try {
    const v = JSON.parse(localStorage.getItem(PASS) || 'null') as Partial<FloorSession> | null;
    return v && typeof v.token === 'string' && /^[0-9a-f]{64}$/.test(v.token) && typeof v.phone === 'string' ? { token: v.token, phone: v.phone } : null;
  } catch { return null; }
};
let now: FloorSession | null = read();
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
// Signed in or out in another tab of this browser: follow it.
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === PASS || e.key === null) { now = read(); subs.forEach(fn => fn()); } });

export const floorSession = (): FloorSession | null => now;
export function setFloorSession(s: FloorSession | null): void {
  now = s;
  try { if (s) localStorage.setItem(PASS, JSON.stringify(s)); else localStorage.removeItem(PASS); } catch { /* private mode: kept until the page closes */ }
  subs.forEach(fn => fn());
}
/** The floor sign-in on this phone, live: the app shows the floor screens while there is one. */
export const useFloorSession = (): FloorSession | null => useSyncExternalStore(subscribe, floorSession);

/** The server stopped honouring this pass (a new PIN, or signed in on five other phones since): back to the sign-in
 *  page, which says so once. Only for the pass the phone still holds: a late answer to an earlier call changes nothing. */
export function floorSessionEnded(token: string | null): void {
  if (!now || now.token !== token) return;
  try { localStorage.setItem(ENDED, '1'); } catch { /* the sign-in page just opens without the note */ }
  setFloorSession(null);
}
export function floorEnded(): boolean {
  try { return localStorage.getItem(ENDED) === '1'; } catch { return false; }
}
export function clearFloorEnded(): void {
  try { localStorage.removeItem(ENDED); } catch { /* nothing was kept */ }
}

export function wasFloorDevice(): boolean {
  try { return localStorage.getItem(DEVICE) === '1'; } catch { return false; }
}
export function markFloorDevice(on: boolean): void {
  try { if (on) localStorage.setItem(DEVICE, '1'); else localStorage.removeItem(DEVICE); } catch { /* private mode: just not remembered */ }
}
