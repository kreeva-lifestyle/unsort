// The Jobwork list's toolbar, in the Purchase Orders look (owner, 16 Dec
// 2026: "match this design aesthetics with PO and add filter for type of
// job"): one card with the search, a Filters button, the quick slices (All
// open · Overdue · To pay · Urgent) and Bulk pay; Filters opens a panel with
// Jobworker and Type of job. Presentational — the page owns every value.
import { useState } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { FILTERS, type JobFilter } from './jobworkApi';

const quiet: React.CSSProperties = { ...S.btnGhost, color: T.tx3, borderColor: T.bd2, background: 'rgba(255,255,255,0.03)', display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 };
const lit: React.CSSProperties = { color: T.ac2, borderColor: T.ac3, background: T.ac3 };

export default function JobToolbar({ search, onSearch, filter, onFilter, slices, vendor, vendors, onVendor, jobType, jobTypes, onJobType, bulkPay, drafts, phone = false }: {
  search: string; onSearch: (v: string) => void;
  /** A phone: a shorter hint, so it fits beside Filters. */
  phone?: boolean;
  filter: JobFilter; onFilter: (f: JobFilter) => void;
  /** The quick slices offered (the Open tab only; To pay for admin / manager). */
  slices: JobFilter[];
  vendor: string | null; vendors: string[]; onVendor: (v: string | null) => void;
  jobType: string | null; jobTypes: string[]; onJobType: (t: string | null) => void;
  bulkPay?: React.ReactNode;
  /** The Drafts tab: only the search applies. */
  drafts: boolean;
}) {
  const [open, setOpen] = useState(false);
  const active = [vendor, jobType].filter(Boolean).length;
  const select = (value: string | null, on: (v: string | null) => void, all: string, list: string[], label: string) => (
    <div>
      <label style={S.fLabel}>{label}</label>
      <select value={value ?? ''} onChange={e => on(e.target.value || null)} aria-label={label} style={{ ...S.fInput, color: value ? T.tx : T.tx3 }}>
        <option value="">{all}</option>
        {value && !list.includes(value) && <option value={value}>{value}</option>}
        {list.map(v => <option key={v} value={v}>{v}</option>)}
      </select>
    </div>
  );
  return (
    <>
      <div className="jw-toolbar" style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${T.bd}`, borderRadius: 10, padding: '10px 14px', marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
          <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, fill: 'none', stroke: T.tx3, strokeWidth: 1.8, opacity: 0.5 }}><path d="M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35" /></svg>
          <input value={search} onChange={e => onSearch(e.target.value)} placeholder={phone ? 'SKU, jobworker or JW #' : 'Search SKU, jobworker, job type or JW #'} aria-label="Search jobs" style={{ ...S.fSearch, background: 'transparent', border: 'none', width: '100%' }} />
        </div>
        {!drafts && (
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="jw-share-btn" style={{ ...quiet, ...(open || active ? lit : {}) }}>
            <svg viewBox="0 0 24 24" style={{ width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 2 }}><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
            Filters{active ? ` (${active})` : ''}
          </button>
        )}
        {!drafts && slices.length > 0 && (
          <div className="jw-filters" style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
            {slices.map(id => {
              const on = filter === id, urgent = id === 'urgent', f = FILTERS.find(x => x.id === id);
              return (
                <button key={id} type="button" onClick={() => onFilter(id)} aria-pressed={on}
                  style={{ ...quiet, ...(on ? (urgent ? { color: T.re, borderColor: alpha(T.re, 0.35), background: alpha(T.re, 0.1) } : lit) : {}) }}>
                  {urgent && <span style={{ width: 7, height: 7, borderRadius: 4, background: T.re, flexShrink: 0 }} />}{f?.label}
                </button>
              );
            })}
          </div>
        )}
        {!drafts && bulkPay}
      </div>
      {open && !drafts && (
        <div className="jw-filter-panel" style={{ marginBottom: 10, padding: 14, background: T.glass1, border: `1px solid ${T.bd}`, borderRadius: T.rLg }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            {select(vendor, onVendor, 'All jobworkers', vendors, 'Jobworker')}
            {select(jobType, onJobType, 'All types', jobTypes, 'Type of job')}
          </div>
          {active > 0 && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}><button type="button" onClick={() => { onVendor(null); onJobType(null); }} style={{ ...S.btnGhost, ...S.btnSm, color: T.tx3, border: `1px solid ${T.bd2}`, background: T.glass1 }}>Clear filters</button></div>}
        </div>
      )}
    </>
  );
}
