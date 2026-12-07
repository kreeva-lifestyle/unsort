// Who wrote each order down (owner, 7 Dec 2026: "show created by in UI").
// An order row only carries the user's id, so the names are looked up once
// for the list on screen. A failed look-up is not worth an error toast: the
// list simply shows no name, and the failure goes to the error log.
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';

/** id → name for the people who created these orders. */
export async function creatorNames(rows: { created_by: string | null }[]): Promise<Record<string, string>> {
  const ids = [...new Set(rows.map(r => r.created_by).filter((x): x is string => !!x))];
  const names: Record<string, string> = {};
  if (!ids.length) return names;
  const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', ids);
  if (error) { logSwallowed('order creator names', error); return names; }
  for (const u of (data ?? []) as { id: string; full_name: string | null }[]) names[u.id] = u.full_name?.trim() || 'User';
  return names;
}
