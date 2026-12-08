import React, { useState, useEffect, useRef, Component, Suspense } from 'react';
import { friendlyError } from './lib/friendlyError';

// Preload logo immediately for short-link pages — fires before React renders anything,
// so the 474KB PNG downloads in parallel with JS chunk evaluation.
if (window.location.hash.startsWith('#/s/')) {
  const _lnk = document.createElement('link');
  _lnk.rel = 'preload'; _lnk.as = 'image'; _lnk.href = '/arya-designs-logo.png';
  document.head.appendChild(_lnk);
}

// Error boundary to prevent blank screen crashes
class ErrorBoundary extends Component<{ children: React.ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    logError(error, 'boundary', { componentStack: errorInfo.componentStack || undefined });
  }
  render() {
    if (this.state.error) return <div style={{ minHeight: '100dvh', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' as const, gap: 14, padding: 20, position: 'relative' }}>
      <div style={{ position: 'absolute', top: '30%', left: '40%', width: 300, height: 300, background: `radial-gradient(circle, ${T.ac3} 0%, transparent 70%)`, pointerEvents: 'none' }} />
      <div style={{ position: 'relative', zIndex: 1, background: T.s, backdropFilter: 'blur(24px)', border: `1px solid ${T.bd}`, borderRadius: T.rXl, padding: '28px 32px', textAlign: 'center' as const, maxWidth: 380, boxShadow: '0 16px 48px rgba(0,0,0,.4)' }}>
        <p style={{ color: T.tx, fontSize: 14, fontWeight: 600, fontFamily: T.sora, marginBottom: 6 }}>Something went wrong</p>
        <p style={{ color: T.tx3, fontSize: 11, marginBottom: 16, lineHeight: 1.5 }}>{friendlyError(this.state.error)}</p>
        <button onClick={() => window.location.reload()} style={{ ...S.btnPrimary, padding: '7px 18px', fontSize: 11 }}>Reload</button>
      </div>
    </div>;
    return this.props.children;
  }
}

import { retryImport } from './lib/retryImport';

const BrandTagPrinter = retryImport(() => import('./pages/BrandTags'));
const PackTime = retryImport(() => import('./pages/PackTime'));
const CashChallan = retryImport(() => import('./pages/CashChallan'));
const PurchaseOrders = retryImport(() => import('./pages/PurchaseOrders'));
const JobworkPage = retryImport(() => import('./pages/Jobwork'));
const FlowPage = retryImport(() => import('./pages/Flow'));
const SettingsPage = retryImport(() => import('./pages/Settings'));
const Inventory = retryImport(() => import('./pages/Inventory'));
const Minis = retryImport(() => import('./pages/Minis'));
const ListingAIPage = retryImport(() => import('./pages/ListingAIPage'));
const PrintStation = retryImport(() => import('./pages/PrintStation'));
const LazyTracklyRedirect = retryImport(() => import('./components/minis/TracklyRedirect'));
const LazyPasswordReset = retryImport(() => import('./pages/PasswordReset'));
const LazyPublicRateCard = retryImport(() => import('./components/minis/vendorstudio/PublicRateCard'));
// Playbook division: its own shell, loaded only when picked (src/playbook/).
const LazyPlaybookApp = retryImport(() => import('./playbook/PlaybookApp'), PlaybookUnavailable);
// A Flow floor sign-in (phone number + PIN) gets these screens instead of the app (src/components/flow/floor/).
const LazyFloorGate = retryImport(() => import('./components/flow/floor/FloorGate'));
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import SidebarComponent from './components/layout/Sidebar';
import HeaderComponent from './components/layout/Header';
import ToastContainerComponent from './components/layout/ToastContainer';
import OfflineBar from './components/ui/OfflineBar';
import ViewportDebug from './components/ui/ViewportDebug';
import { T, S, Icon } from './lib/theme';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { NotificationProvider, useNotifications } from './hooks/useNotifications';
import { BreadcrumbProvider } from './hooks/useBreadcrumb';
import { closeAllLayers, closeTopLayer, useBackClose } from './hooks/useBackClose';

import { TAB_IDS, canAccessTab, canSeeDashboardData, getFirstAllowedTab } from './lib/tabs';
import HomeLite from './components/dashboard/HomeLite';
import { initGlobalPrintMode } from './lib/printQueue';
import { logError } from './lib/errorLogger';
import { useViewportRestore } from './hooks/useViewportRestore';
import { useDivision, getDivision } from './lib/division';
import { PlaybookBoundary, PlaybookUnavailable } from './components/brand/DivisionFallback';
import { useFloorSession } from './components/flow/floor/floorDevice';
// Public routes (share links, password reset) render OUTSIDE .main-area, so
// they don't get <main>'s scroll. #root is a fixed overflow:hidden frame -
// without their own scroll container, tall public pages clip below the fold.
const PubScroll = ({ children }: { children: React.ReactNode }) => (
  <div style={{ height: '100%', overflowY: 'auto', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>{children}</div>
);

const getTabFromHash = () => {
  const h = window.location.hash.replace(/^#\/?/, '').split('/')[0];
  return (TAB_IDS as readonly string[]).includes(h) ? h : 'dashboard';
};

const MainApp = () => {
  const { profile, profileError, reloadProfile } = useAuth();
  const { addToast, notifications, markAsRead, toasts } = useNotifications();
  const [tab, setTabState] = useState(getTabFromHash);
  const [notifItemId, setNotifItemId] = useState<string | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mounted, setMounted] = useState<Set<string>>(new Set([getTabFromHash()]));

  const checkTab = (t: string) => canAccessTab(profile?.role, t, profile?.module_access);

  // Central navigate — updates URL + state
  const fallback = () => getFirstAllowedTab(profile?.role, profile?.module_access);
  const setTab = (t: string) => {
    if (!(TAB_IDS as readonly string[]).includes(t)) t = fallback();
    if (!checkTab(t)) t = fallback();
    // Modals/overlays are portalled to document.body, i.e. OUTSIDE the hidden
    // page wrapper — without this they stay painted over the next tab.
    closeAllLayers();
    setMobileMenu(false);
    const newHash = `#/${t}`;
    if (window.location.hash !== newHash) window.history.pushState(null, '', newHash);
    setTabState(t);
  };

  // The mobile "More" drawer gets its own history entry, so Back shuts it
  // instead of navigating away with the drawer still covering the screen.
  useBackClose(mobileMenu, () => setMobileMenu(false));

  // Browser back/forward + address-bar hash edits. hashchange is required:
  // typing #/settings or clicking an in-page #/ link fires ONLY hashchange,
  // never popstate, so those navigations used to do nothing.
  useEffect(() => {
    const onPop = () => {
      setMobileMenu(false); // the drawer used to stay open across a Back
      const t = getTabFromHash();
      if (checkTab(t)) { setTabState(t); return; }
      // Rejected tab: rewrite the URL too, otherwise the address bar keeps
      // advertising a page the user can't open and Back gets stuck on it.
      const f = fallback();
      window.history.replaceState(null, '', `#/${f}`);
      setTabState(f);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('hashchange', onPop); };
  }, [profile]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (getDivision() === 'playbook') return;   // DailyWork is hidden behind Playbook: its shortcuts must not fire
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        // Registered layers first (works for full-screen overlays too); fall
        // back to the old DOM guess for modals not yet on the hook.
        if (!closeTopLayer()) document.querySelector<HTMLElement>('.modal-inner span[style*="cursor: pointer"]')?.click();
        return;
      }
      if (mod && e.key === 'f') { e.preventDefault(); document.querySelector<HTMLInputElement>('input[type="text"][placeholder*="earch"], input[type="search"]')?.focus(); return; }
      if (mod && e.key === 'n') { e.preventDefault(); document.querySelector<HTMLElement>('.fab')?.click(); return; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Ensure initial hash exists so back button has something to pop
  useEffect(() => {
    if (!window.location.hash) window.history.replaceState(null, '', `#/${tab}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redirect to dashboard if current tab became unauthorized after profile loads
  useEffect(() => {
    if (!profile || checkTab(tab)) return;
    const f = fallback();
    window.history.replaceState(null, '', `#/${f}`); // replace: don't burn a Back press
    setTabState(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Load the global print mode (shared across all users) + keep it live
  useEffect(() => { if (!profile) return; return initGlobalPrintMode(); }, [profile]);

  // Per-tab scroll memory. All pages share the single <main> scroller, so
  // without this, switching tabs left you at the previous page's offset.
  const mainRef = useRef<HTMLElement>(null);
  const scrollByTab = useRef<Record<string, number>>({});
  const prevTab = useRef(tab);
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    if (prevTab.current !== tab) {
      scrollByTab.current[prevTab.current] = el.scrollTop;
      prevTab.current = tab;
      el.scrollTop = scrollByTab.current[tab] ?? 0;
    }
  }, [tab]);

  // Lazy mount: only mount a page once its tab is selected
  useEffect(() => { setMounted(prev => { if (prev.has(tab)) return prev; const next = new Set(prev); next.add(tab); return next; }); }, [tab]);
  const titles: Record<string, string> = { dashboard: 'Dashboard', inventory: 'Inventory', brandtag: 'Brand Tags', packtime: 'PackStation', challan: 'Cash Challan', purchaseorders: 'Purchase Orders', jobwork: 'Jobwork', flow: 'Flow', listingai: 'Listing AI', minis: 'Minis', printstation: 'Print Station', settings: 'Settings' };
  const handleNotifClick = (n: any) => {
    if (n.entity_id) { setTab('inventory'); setNotifItemId(n.entity_id); }
  };
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { const v = localStorage.getItem('sidebarOpen'); return v === null ? true : v === '1'; } catch { return true; }
  });
  useEffect(() => { try { localStorage.setItem('sidebarOpen', sidebarOpen ? '1' : '0'); } catch { /* private mode */ } }, [sidebarOpen]);

  // iOS standalone keyboard bug: the layout viewport shrinks by the status-bar
  // height the first time the keyboard opens and never grows back on its own.
  // See src/hooks/useViewportRestore.ts for the mechanism and the fix.
  useViewportRestore();

  // height (NOT minHeight): a child's percentage height cannot resolve against
  // an auto-height parent per spec — WebKit enforces this, so with minHeight
  // the .main-area 100% collapsed and scrolling died in Safari.
  return (<div style={{ height: '100%', background: T.bg, width: '100%', overflowX: 'hidden', position: 'relative' }}>
    <div className="app-glows" aria-hidden="true" />
    <SidebarComponent activeTab={tab} setActiveTab={(t) => { setTab(t); setNotifItemId(null); setMobileMenu(false); }} profile={profile} collapsed={!sidebarOpen} />
    {/* Mobile overlay */}
    <div className="mobile-overlay" onClick={() => setMobileMenu(false)} style={{ display: 'none', position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 98, opacity: mobileMenu ? 1 : 0, pointerEvents: mobileMenu ? 'auto' : 'none', transition: 'opacity .25s ease', backdropFilter: 'blur(2px)' }} />
    {/* Mobile sidebar drawer */}
    <div className="mobile-drawer" style={{ display: 'none', position: 'fixed', top: 0, left: 0, width: 260, height: 'calc(100dvh - 60px)', zIndex: 101, transform: mobileMenu ? 'translateX(0)' : 'translateX(-100%)', transition: 'transform .3s cubic-bezier(.4,0,.2,1)', boxShadow: mobileMenu ? '4px 0 24px rgba(0,0,0,.4)' : 'none' }}>
      <SidebarComponent activeTab={tab} setActiveTab={(t) => { setTab(t); setNotifItemId(null); setMobileMenu(false); }} profile={profile} />
    </div>
    <div className="main-area" style={{ marginLeft: sidebarOpen ? 220 : 0, display: 'flex', flexDirection: 'column', maxWidth: '100vw', transition: 'margin-left .25s cubic-bezier(.4,0,.2,1)' }}>
      {/* Mobile bottom nav */}
      {/* Bottom padding (home-indicator inset) lives in index.css (.mobile-hamburger)
          — the single owner; a second inline value here used to fight it. */}
      <div className="mobile-hamburger" style={{ display: 'none', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 102, background: T.s, borderTop: `1px solid ${T.bd}`, padding: '8px 0', justifyContent: 'space-around' }}>
        {[{ id: 'dashboard', icon: 'grid', label: 'Home' }, { id: 'inventory', icon: 'box', label: 'Inventory' }, { id: 'packtime', icon: 'scan', label: 'PackStation' }, { id: 'challan', icon: 'file', label: 'Challan' }].filter(t => checkTab(t.id)).map(t => (
          <a key={t.id} href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); setTab(t.id); setMobileMenu(false); }} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, cursor: 'pointer', textDecoration: 'none', padding: '2px 16px', color: tab === t.id ? T.ac : T.tx3, fontSize: 10, fontWeight: 500, transition: 'color .2s ease', position: 'relative', WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}>
            <Icon name={t.icon} size={20} /><span>{t.label}</span>
            {tab === t.id && <span style={{ position: 'absolute', top: -8, width: 20, height: 3, borderRadius: 2, background: T.ac, boxShadow: `0 0 8px ${T.ac44}`, animation: 'tabDot .25s cubic-bezier(.2,.9,.3,1)' }} />}
          </a>
        ))}
        {/* More — opens full sidebar drawer for Brand Tags / Settings / anything else */}
        <button type="button" onClick={() => setMobileMenu(true)} aria-haspopup="dialog" aria-expanded={mobileMenu} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, cursor: 'pointer', padding: '2px 16px', background: 'none', border: 0, font: 'inherit', color: (mobileMenu || !['dashboard', 'inventory', 'packtime', 'challan'].includes(tab)) ? T.ac : T.tx3, fontSize: 10, fontWeight: 500 }}>
          <svg viewBox="0 0 24 24" style={{ width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }}><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>
          <span>More</span>
        </button>
      </div>
      <HeaderComponent title={titles[tab]} onNotifClick={handleNotifClick} notifications={notifications} markAsRead={markAsRead} addToast={addToast} sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen(o => !o)} />
      <main ref={mainRef} style={{ flex: 1, overflow: 'auto' }}>
        <Suspense fallback={<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>}>
        {mounted.has('dashboard') && <div style={{ display: tab === 'dashboard' ? 'block' : 'none' }}>{canSeeDashboardData(profile?.role, profile?.module_access) ? <Dashboard navigateTo={setTab} active={tab === 'dashboard'} /> : <HomeLite navigateTo={setTab} />}</div>}
        {mounted.has('inventory') && checkTab('inventory') && <div style={{ display: tab === 'inventory' ? 'block' : 'none' }}><Inventory openItemId={notifItemId} onItemOpened={() => setNotifItemId(null)} active={tab === 'inventory'} /></div>}
        {mounted.has('brandtag') && checkTab('brandtag') && <div style={{ display: tab === 'brandtag' ? 'block' : 'none' }}><BrandTagPrinter /></div>}
        {mounted.has('packtime') && checkTab('packtime') && <div style={{ display: tab === 'packtime' ? 'block' : 'none' }}><PackTime active={tab === 'packtime'} /></div>}
        {mounted.has('challan') && checkTab('challan') && <div style={{ display: tab === 'challan' ? 'block' : 'none' }}><CashChallan active={tab === 'challan'} /></div>}
        {mounted.has('purchaseorders') && checkTab('purchaseorders') && <div style={{ display: tab === 'purchaseorders' ? 'block' : 'none' }}><PurchaseOrders active={tab === 'purchaseorders'} /></div>}
        {mounted.has('jobwork') && checkTab('jobwork') && <div style={{ display: tab === 'jobwork' ? 'block' : 'none' }}><JobworkPage /></div>}
        {mounted.has('flow') && checkTab('flow') && <div style={{ display: tab === 'flow' ? 'block' : 'none' }}><FlowPage active={tab === 'flow'} /></div>}
        {mounted.has('listingai') && checkTab('listingai') && <div style={{ display: tab === 'listingai' ? 'block' : 'none' }}><ListingAIPage active={tab === 'listingai'} /></div>}
        {mounted.has('minis') && checkTab('minis') && <div style={{ display: tab === 'minis' ? 'block' : 'none' }}><Minis navigateTo={setTab} active={tab === 'minis'} /></div>}
        {mounted.has('printstation') && checkTab('printstation') && <div style={{ display: tab === 'printstation' ? 'block' : 'none' }}><PrintStation active={tab === 'printstation'} /></div>}
        {mounted.has('settings') && <div style={{ display: tab === 'settings' ? 'block' : 'none' }}><SettingsPage profile={profile} addToast={addToast} active={tab === 'settings'} /></div>}
        {/* The content area used to render literally nothing when the tab was
            gated and `profile` never loaded — a permanent blank screen with no
            way back except the sidebar. */}
        {!checkTab(tab) && (
          <div style={{ padding: 60, textAlign: 'center', color: T.tx3, fontSize: 13, lineHeight: 1.7 }}>
            {profile
              ? <>You don’t have access to this page.<br /><span onClick={() => setTab(fallback())} style={{ color: T.ac2, cursor: 'pointer', textDecoration: 'underline' }}>Go to {titles[fallback()] || 'Home'}</span></>
              : profileError
                ? <>Couldn’t load your profile — check your connection.<br /><button type="button" onClick={() => { void reloadProfile(); }} style={{ ...S.btnGhost, marginTop: 12, minHeight: 44 }}>Retry</button></>
                : <><div className="spinner" style={{ margin: '0 auto 14px' }} />Loading your profile…</>}
          </div>
        )}
        </Suspense>
      </main>
    </div>
    <ToastContainerComponent toasts={toasts} />
    <OfflineBar />
    <InstallPrompt />
    <ViewportDebug />
  </div>);
};

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [dismissed, setDismissed] = useState(() => !!sessionStorage.getItem('pwa-dismiss'));
  useEffect(() => {
    const h = (e: any) => { e.preventDefault(); setDeferredPrompt(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (!deferredPrompt || dismissed) return null;
  return (
    <div style={{ position: 'fixed', bottom: 'calc(var(--nav-h, 60px) + 10px)', right: 16, zIndex: 200, background: 'rgba(14,18,30,.96)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${T.ac3}`, borderRadius: 10, padding: '8px 10px 8px 12px', boxShadow: '0 8px 24px rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', gap: 8, animation: 'slideUp .3s cubic-bezier(.2,.9,.3,1)' }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: T.tx2 }}>Install app</span>
      <button onClick={() => { deferredPrompt.prompt(); setDeferredPrompt(null); }} style={{ ...S.btnPrimary, padding: '5px 12px', fontSize: 10, flexShrink: 0 }}>Install</button>
      <button type="button" onClick={() => { setDismissed(true); sessionStorage.setItem('pwa-dismiss', '1'); }} style={{ ...S.modalClose, margin: '-8px -8px -8px 0' }} aria-label="Close">&#215;</button>
    </div>
  );
};

export default function App() {
  // Short-circuit all auth/providers for public short links — AuthProvider never mounts,
  // Supabase client never initializes, saving ~100ms on every cold open.
  const hash = window.location.hash;
  const shortMatch = hash.match(/^#\/s\/([a-zA-Z0-9_-]{3,32})$/);
  if (shortMatch) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#000' }} />}>
          <LazyTracklyRedirect shortCode={shortMatch[1]} />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return <ErrorBoundary><AuthProvider><AppContent /></AuthProvider></ErrorBoundary>;
}

const AppContent = () => {
  const auth = useAuth();
  const division = useDivision();
  const floor = useFloorSession();

  // Password recovery callback — Supabase redirects with #access_token=...&type=recovery
  const hash = window.location.hash;
  // useAuth latches the recovery link once (auth-js clears the hash as soon
  // as it has read the token); a locked device must pass Face ID before it
  // can reach a form that changes the kept session's password.
  if (auth?.recovery && !auth.locked) return <Suspense fallback={<div style={{ minHeight: '100dvh', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div>}><PubScroll><LazyPasswordReset /></PubScroll></Suspense>;

  // Seller rate-card link — no auth; the token is validated server-side.
  const rcMatch = hash.match(/^#\/rc\/([a-f0-9]{32})$/);
  if (rcMatch) return <Suspense fallback={<div style={{ minHeight: '100dvh', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div>}><PubScroll><LazyPublicRateCard token={rcMatch[1]} /></PubScroll></Suspense>;

  const shortMatch = hash.match(/^#\/s\/([a-zA-Z0-9_-]{3,32})$/);
  if (shortMatch) return <Suspense fallback={<div style={{ minHeight: '100dvh', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div>}><LazyTracklyRedirect shortCode={shortMatch[1]} /></Suspense>;

  // A Flow floor sign-in (phone number + PIN) holds a pass, not an account: it gets the floor screens and nothing
  // else, without waiting for a staff session to be looked up. A staff sign-in that is open on this device comes first.
  if (floor && (!auth?.user || auth.locked)) return <Suspense fallback={<div style={{ minHeight: '100dvh', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div>}><LazyFloorGate pass={floor.token} /></Suspense>;

  if (!auth?.ready && auth?.loading) return <div style={{ minHeight: '100dvh', width: '100%', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14 }}><div style={{ fontSize: 20, fontWeight: 700, fontFamily: T.sora, letterSpacing: -0.5, background: `linear-gradient(135deg, ${T.ac}, ${T.ac2})`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>DailyOffice</div><div className="spinner" /><p style={{ color: T.tx3, fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase' }}>{auth?.slow ? 'Still connecting…' : 'LOADING'}</p></div>;
  if (!auth?.user || auth.locked) return <Login signIn={auth.signIn} locked={auth.locked} unlockWithFaceId={auth.unlockWithFaceId} />;
  return <Divisions division={division} />;
};

// DailyWork stays mounted (hidden) while Playbook is open, once it has been
// opened: switching must not throw away a half-filled form, a running Listing
// AI batch or a Brand Tags import. Playbook is lazy and fenced by its own error
// screen, which always offers the way back to DailyWork.
const Divisions = ({ division }: { division: 'dailywork' | 'playbook' }) => {
  const [dwOpened, setDwOpened] = useState(division === 'dailywork');
  useEffect(() => { if (division === 'dailywork') setDwOpened(true); }, [division]);
  const pb = division === 'playbook';
  return <>
    {dwOpened && <div style={{ display: pb ? 'none' : 'contents' }}><NotificationProvider><BreadcrumbProvider><MainApp /></BreadcrumbProvider></NotificationProvider></div>}
    {pb && <PlaybookBoundary><Suspense fallback={<div style={{ height: '100%', background: T.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div className="spinner" /></div>}><LazyPlaybookApp /></Suspense></PlaybookBoundary>}
  </>;
};
