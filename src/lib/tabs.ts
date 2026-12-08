export const TAB_IDS = ['dashboard', 'inventory', 'brandtag', 'packtime', 'challan', 'purchaseorders', 'jobwork', 'flow', 'listingai', 'minis', 'printstation', 'settings'] as const;

const TAB_TO_MODULE: Record<string, string> = {
  dashboard: 'dashboard', inventory: 'inventory', brandtag: 'brandtag',
  packtime: 'packtime', challan: 'challan', purchaseorders: 'purchaseorders', jobwork: 'jobwork', flow: 'flow', listingai: 'listingai', attendance: 'attendance', minis: 'minis', printstation: 'printstation',
};

export const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard data', inventory: 'Inventory', extras: 'Spare Parts',
  packtime: 'PackStation', brandtag: 'Brand Tags', challan: 'Cash Challan',
  cashbook: 'Cash Book', purchaseorders: 'Purchase Orders', jobwork: 'Jobwork', flow: 'Flow', listingai: 'Listing AI', attendance: 'Attendance', minis: 'Minis', printstation: 'Print Station',
};

export const ALL_MODULE_KEYS = Object.keys(MODULE_LABELS);

export const getFirstAllowedTab = (role: string | null | undefined, moduleAccess?: Record<string, boolean> | null): string => {
  for (const t of TAB_IDS) {
    if (t !== 'settings' && canAccessTab(role, t, moduleAccess)) return t;
  }
  return 'settings';
};

// Sub-module keys that are NOT tabs — `extras` (Spare Parts inside Inventory)
// and `cashbook` (Cash Book inside Cash Challan) — never reach canAccessTab.
// Pages used to test `module_access?.x !== false` inline; this is the one
// auditable place for that rule. Admins always pass, as with tabs.
export const canAccessModule = (role: string | null | undefined, key: string, moduleAccess?: Record<string, boolean> | null): boolean => {
  if (role === 'admin') return true;
  return !(moduleAccess && moduleAccess[key] === false);
};

// The admin's "Dashboard" toggle governs the dashboard DATA (revenue, alerts,
// trends). The Home tab itself is always reachable: without the data it
// shows only the greeting and the user's quick-access chips (HomeLite).
export const canSeeDashboardData = (role: string | null | undefined, moduleAccess?: Record<string, boolean> | null): boolean =>
  !!role && canAccessModule(role, 'dashboard', moduleAccess);

export const canAccessTab = (role: string | null | undefined, tab: string, moduleAccess?: Record<string, boolean> | null): boolean => {
  if (!role) return tab === 'dashboard';
  // The role 'floor' was the first Flow floor login and is no longer given out (floor people sign in with a phone
  // number and a PIN and have no account). An account still carrying it opens nothing.
  if (role === 'floor') return false;
  if (tab === 'settings' || tab === 'dashboard') return true;
  if (role === 'admin') return true;
  const modKey = TAB_TO_MODULE[tab];
  if (modKey && moduleAccess && moduleAccess[modKey] === false) return false;
  if (role === 'manager') return true;
  // Operators are excluded from finance-adjacent modules by default (an admin
  // can still grant access per-user via module_access) — purchase orders carry
  // vendor rates and order values, same sensitivity as the challan book.
  if (role === 'operator') return !['brandtag', 'challan', 'attendance', 'minis', 'purchaseorders', 'listingai'].includes(tab);
  return ['dashboard', 'inventory', 'settings'].includes(tab);
};
