// The suppliers a costing line may name: the active suppliers in Contacts
// (po_vendors) and the in-house names (owner, 27 Dec 2026: "the supplier name
// should be there [in Contacts] in case you wish to add it in product
// costing"). A name picked from here is spelled exactly as on purchase
// orders, so the PO form can find the sheet's lines for that vendor.
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { logSwallowed } from '../../../lib/errorLogger';
import { loadInhouse } from './inhouse';

/** null while loading or when the list could not be read (then nothing is refused). */
export function useContactSuppliers(): string[] | null {
  const [names, setNames] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('po_vendors').select('name').or('is_active.is.null,is_active.eq.true').order('name').limit(1000),
      loadInhouse(),
    ]).then(([v, h]) => {
      if (!alive) return;
      if (v.error) { logSwallowed('Costing suppliers from Contacts', v.error); return; }
      const list = [...((v.data ?? []) as { name: string }[]).map(x => x.name.trim()), ...h.names].filter(Boolean);
      setNames([...new Map(list.map(n => [key(n), n])).values()]);
    });
    return () => { alive = false; };
  }, []);
  return names;
}

export const key = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
