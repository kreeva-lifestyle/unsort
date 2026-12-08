// Is this sign-in a Flow floor sign-in (a phone number and a PIN)? Its account
// is stamped app_metadata.flow_login by the flow-login function, and it never
// sees the app, only the floor screens. The stamp is inside the kept session,
// so a floor phone opens straight on its own screens. The phone also remembers
// that it was last used this way: the sign-in page then opens on phone + PIN.
// Kept tiny and free of imports: App.tsx loads it on every start.
const KEY = 'do.floor.device';

export function isFloorLogin(user: { app_metadata?: Record<string, unknown> | null } | null | undefined): boolean {
  return user?.app_metadata?.flow_login === true;
}
export function wasFloorDevice(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
export function markFloorDevice(on: boolean): void {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private mode: just not remembered */ }
}
