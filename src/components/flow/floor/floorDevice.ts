// Is this sign-in a Flow floor login (role 'floor')? Such a login never sees
// the app, only the floor screens. The profile says so once it has loaded;
// until then the phone goes by what it was last time, so a floor phone opens
// straight on its own screens instead of flashing the app first. Kept tiny
// and free of imports: App.tsx loads it on every start.
const KEY = 'do.floor.device';

export function isFloorLogin(profile: { role?: string | null } | null | undefined): boolean {
  try {
    if (!profile) return localStorage.getItem(KEY) === '1';
    const floor = profile.role === 'floor';
    // Remembering it here (the same value every time it is asked) keeps App.tsx to one line.
    if (floor) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY);
    return floor;
  } catch { return profile?.role === 'floor'; }
}
