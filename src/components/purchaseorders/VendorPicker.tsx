// Vendor autosuggest for the PO form and the Jobwork form. Selecting a saved
// vendor snapshots its id/name/phone. Contacts are added ONLY on the Contacts
// page (owner, 27 Dec 2026: "User cant add contact from cash challan/Po/JW.
// Only way to add is contact"): the quick-add that lived here is gone, and a
// name that is not saved says to add it in Contacts first. An order is only
// saved for a vendor picked here (owner, 27 Nov 2026).
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { logSwallowed } from '../../lib/errorLogger';
import type { POVendor } from '../../types/database';

type Picked = { id: string | null; name: string; phone: string };
type VendorRow = Pick<POVendor, 'id' | 'name' | 'phone'>;
/** Letters to type before names are looked up and listed (owner, 31 Dec 2026: "On every 2 letter type show the list names"). */
const MIN_CHARS = 2;

/** The one saved vendor with exactly this name (any letter case), or null — a name typed in full but not tapped still finds its contact. */
export async function vendorNamed(name: string): Promise<Picked | null> {
  if (name.includes('*')) return null; // PostgREST reads * as "anything": not an exact name
  const { data, error } = await supabase.from('po_vendors').select('id, name, phone')
    .eq('is_active', true).ilike('name', name.trim().replace(/[\\%_]/g, '\\$&')).limit(2);
  // No match, two contacts of that name, or a failed look-up: the form asks for the vendor to be picked or added.
  if (error) { logSwallowed('PO vendor by name', error); return null; }
  const rows = (data as VendorRow[] | null) ?? [];
  return rows.length === 1 ? { id: rows[0].id, name: rows[0].name, phone: rows[0].phone || '' } : null;
}

/** The contact as it is saved today; null when it is gone or the look-up failed (the caller keeps what it has). */
export async function vendorById(id: string): Promise<Picked | null> {
  const { data, error } = await supabase.from('po_vendors').select('id, name, phone').eq('id', id).maybeSingle();
  if (error) { logSwallowed('PO vendor contact', error); return null; }
  return data ? { id: data.id, name: data.name, phone: data.phone || '' } : null;
}

export default function VendorPicker({ value, onPick, addToast, disabled }: {
  value: string;
  phone: string; // still accepted from the parent; intentionally NOT reused on manual edits (see onChange note)
  onPick: (v: Picked) => void;
  addToast: (m: string, t?: string) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState(value);
  const [suggestions, setSuggestions] = useState<VendorRow[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setQ(value); }, [value]);

  const search = useCallback(async (term: string) => {
    if (term.trim().length < MIN_CHARS) { setSuggestions([]); return; }
    const { data, error } = await supabase.from('po_vendors').select('id, name, phone')
      .eq('is_active', true).ilike('name', `%${term.replace(/[%_]/g, '\\$&')}%`).order('name').limit(6);
    // An empty list on a failed search reads as "not in Contacts" — say that the search failed instead.
    if (error) { addToast(friendlyError(error), 'error'); return; }
    setSuggestions((data as VendorRow[] | null) || []);
  }, [addToast]);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const pick = (v: VendorRow) => {
    onPick({ id: v.id, name: v.name, phone: v.phone || '' });
    setQ(v.name);
    setOpen(false);
  };
  // A typed name that no saved vendor carries: say where it is added (never here).
  const typed = q.trim();
  const unsaved = typed.length >= MIN_CHARS && !suggestions.some(v => v.name.trim().toLowerCase() === typed.toLowerCase());

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => { const v = e.target.value; setQ(v); onPick({ id: null, name: v, phone: '' }); search(v); setOpen(true); }}
        // ^ phone cleared on manual edit: it belonged to the previously PICKED
        //   vendor — carrying it onto a retyped free-text vendor printed the
        //   wrong phone on the PO.
        onFocus={() => { if (q) { search(q); setOpen(true); } }}
        placeholder="Search vendor name…"
        style={{ ...S.fInput, width: '100%' }}
      />
      {open && typed.length >= MIN_CHARS && (suggestions.length > 0 || unsaved) && !disabled && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 30, marginTop: 4, background: T.s2, border: `1px solid ${T.bd2}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.4)', overflow: 'hidden', maxHeight: 260, overflowY: 'auto' }}>
          {suggestions.map(v => (
            <div key={v.id} role="option" aria-selected={false} onClick={() => pick(v)} style={{ padding: '8px 12px', minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', borderBottom: `1px solid ${T.bd}`, fontSize: 13, color: T.tx }}
              onMouseEnter={e => (e.currentTarget.style.background = T.glass2)} onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
              <span style={{ fontWeight: 600 }}>{v.name}</span>
              {v.phone && <span style={{ fontSize: 11, color: T.tx3, marginLeft: 8, fontFamily: T.mono }}>{v.phone}</span>}
            </div>
          ))}
          {unsaved && (
            <div style={{ padding: '10px 12px', fontSize: 12, color: T.tx2, lineHeight: 1.45 }}>
              {suggestions.length ? 'Not in the list? Add them on the Contacts page first, then pick them here.' : `“${typed}” is not in Contacts — add them on the Contacts page first, then pick them here.`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
