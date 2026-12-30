// Settings page — tab router for personal + admin sub-pages.
import { useState, useEffect } from 'react';
import { T, Icon } from '../lib/theme';
import { useBreadcrumb } from '../hooks/useBreadcrumb';
import { useBackClose } from '../hooks/useBackClose';
import MyProfileSettings from '../components/settings/MyProfile';
import CategoriesSettings from '../components/settings/Categories';
import LocationsSettings from '../components/settings/Locations';
import UsersSettings from '../components/settings/Users';
import BrandsSettings from '../components/settings/Brands';
import PackStationSettings from '../components/settings/PackStation';
import PrinterSettings from '../components/settings/PrinterSettings';
import PaymentQR from '../components/settings/PaymentQR';
import ErrorLogs from '../components/settings/ErrorLogs';
import ProblemReports from '../components/settings/ProblemReports';
import ListingAISettings from '../components/settings/ListingAISettings';
import SizeSummariserSettings from '../components/settings/SizeSummariserSettings';
import PricingSettings from '../components/settings/PricingSettings';
import PackCamSettings from '../components/settings/packcam/PackCam';

const TAB_ICONS: Record<string, string> = { myprofile: 'user', categories: 'grid', locations: 'pin', brands: 'tag', users: 'users', packtime: 'scan', packcam: 'layers', reports: 'alert', printers: 'print', listingai: 'cpu', pricing: 'receipt', sizesummariser: 'file' };

export default function Settings({ profile, addToast, active = true }: { profile: any; addToast: (msg: string, type?: string) => void; active?: boolean }) {
  const isAdmin = profile?.role === 'admin';
  const isManager = profile?.role === 'manager';
  const canManage = isAdmin || isManager;
  // Printers config is per-PC (localStorage) — every print-station operator
  // needs it regardless of role, so it lives in the base tab list.
  const tabs = [{ id: 'myprofile', label: 'My Profile' }, { id: 'printers', label: 'Printers' }];
  if (canManage) tabs.push({ id: 'categories', label: 'Categories' }, { id: 'locations', label: 'Locations' }, { id: 'brands', label: 'Brands' }, { id: 'pricing', label: 'Pricing' });
  if (isAdmin) tabs.push({ id: 'users', label: 'Users' }, { id: 'packtime', label: 'PackStation' }, { id: 'packcam', label: 'Pack Cam' }, { id: 'payment', label: 'Payment QR' }, { id: 'listingai', label: 'Listing AI' }, { id: 'sizesummariser', label: 'Size Summariser' }, { id: 'reports', label: 'Problem reports' }, { id: 'errorlogs', label: 'Error Logs' });
  const [tab, setTab] = useState('myprofile');
  // Back returns to My Profile instead of leaving Settings entirely.
  useBackClose(tab !== 'myprofile', () => setTab('myprofile'));
  useEffect(() => { if (!active) setTab('myprofile'); }, [active]);
  const { set: setBreadcrumb } = useBreadcrumb();
  const tabLabel = tabs.find(t => t.id === tab)?.label || '';
  useEffect(() => { setBreadcrumb([tabLabel]); return () => setBreadcrumb(null); }, [tabLabel, setBreadcrumb]);
  return (
    <div className="page-pad" style={{ padding: '14px 16px', animation: 'fi .15s ease' }}>
      <div className="settings-tabs" style={{ display: 'flex', gap: 4, marginBottom: 14, background: 'rgba(255,255,255,0.02)', borderRadius: 8, padding: 3, border: `1px solid ${T.bd}`, overflowX: 'auto' }}>
        {tabs.map(t => (
          <div key={t.id} onClick={() => setTab(t.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 6, fontSize: 12, fontWeight: tab === t.id ? 600 : 400, cursor: 'pointer', background: tab === t.id ? `linear-gradient(135deg, ${T.ac87}, ${T.ac2cc})` : 'transparent', color: tab === t.id ? '#fff' : T.tx3, transition: 'all .15s', whiteSpace: 'nowrap', flex: 'none' }}>
            <Icon name={TAB_ICONS[t.id] || 'grid'} size={14} />
            {t.label}
          </div>
        ))}
      </div>
      {tab === 'myprofile' && <MyProfileSettings addToast={addToast} profile={profile} active={active} />}
      {tab === 'categories' && canManage && <CategoriesSettings addToast={addToast} profile={profile} />}
      {tab === 'locations' && canManage && <LocationsSettings addToast={addToast} canEdit={canManage} />}
      {tab === 'users' && isAdmin && <UsersSettings addToast={addToast} profile={profile} />}
      {tab === 'brands' && canManage && <BrandsSettings addToast={addToast} />}
      {tab === 'pricing' && canManage && <PricingSettings addToast={addToast} />}
      {tab === 'packtime' && isAdmin && <PackStationSettings addToast={addToast} />}
      {tab === 'packcam' && isAdmin && <PackCamSettings addToast={addToast} isAdmin={isAdmin} />}
      {tab === 'printers' && <PrinterSettings addToast={addToast} />}
      {tab === 'payment' && isAdmin && <PaymentQR addToast={addToast} />}
      {tab === 'listingai' && isAdmin && <ListingAISettings addToast={addToast} />}
      {tab === 'sizesummariser' && isAdmin && <SizeSummariserSettings addToast={addToast} />}
      {tab === 'reports' && isAdmin && <ProblemReports addToast={addToast} />}
      {tab === 'errorlogs' && isAdmin && <ErrorLogs addToast={addToast} />}
    </div>
  );
}
