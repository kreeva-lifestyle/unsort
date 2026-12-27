// Product Costing — list of costing sheets (photo, SKU, total cost) with a
// full-sheet editor behind each one. Cost of a garment = Σ over main
// components of Σ over sub-components (qty × selected supplier's rate),
// plus the maintenance %.
import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../../lib/supabase';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { CostingProduct, blankComponent, totalCost, money, buildLibrary } from './costingModel';
import { withTemplates, withCommonTemplates, type CommonSubsMap } from './costingTemplates';
import CostingEditor from './CostingEditor';
import { SubPreset } from './SubChips';
import AskBox from './AskBox';
import CostingThumb from './CostingThumb';
import { useBackClose } from '../../../hooks/useBackClose';
import { PRICING_KEYS, normalizeCosting } from '../pricing/pricingConfig';

const COLS = 'id, sku, image_url, maintenance_pct, components, notes, selling_price, category, attachments, updated_at';

export default function ProductCosting({ addToast }: { addToast: (m: string, t?: string) => void }) {
  const [list, setList] = useState<CostingProduct[] | null>(null);
  const [editing, setEditing] = useState<CostingProduct | null>(null);
  const [search, setSearch] = useState('');
  // Cron-ranked most-repeated sub names (app_settings.costing_top_subs,
  // recounted every 4 days) — the editor shows them as one-tap chips.
  const [topSubs, setTopSubs] = useState<string[]>([]);
  const [commonSubs, setCommonSubs] = useState<CommonSubsMap | null>(null);
  // Whether the open costing already exists in the DB - a new or duplicated
  // one has nothing to delete, so the editor hides its Delete button.
  const [editingSaved, setEditingSaved] = useState(false);
  // Settings → Pricing → "Product costing default": every new sheet starts
  // with this maintenance % (owner's ask) instead of 0.
  const [defaultMaint, setDefaultMaint] = useState(0);

  const load = () => {
    supabase.from('costing_products')
      .select(COLS)
      // Newest sheet first by CREATION, so editing a sheet never moves it in
      // the grid (ordering by updated_at did — owner's complaint).
      .order('created_at', { ascending: false }).order('id').limit(500)
      .then(({ data, error }) => {
        if (error) { addToast(friendlyError(error), 'error'); setList([]); return; }
        setList((data ?? []) as CostingProduct[]);
      });
    // Both cron-built helpers in one read: top sub chips, and the lines
    // common to each main component (app_settings.costing_common_subs).
    supabase.from('app_settings').select('key, value').in('key', ['costing_top_subs', 'costing_common_subs', PRICING_KEYS.costing])
      .then(({ data }) => {
        for (const row of (data as { key: string; value: unknown }[] | null) || []) {
          if (row.key === 'costing_top_subs' && Array.isArray(row.value)) setTopSubs((row.value as unknown[]).map(String));
          if (row.key === 'costing_common_subs' && row.value && typeof row.value === 'object') setCommonSubs(row.value as CommonSubsMap);
          if (row.key === PRICING_KEYS.costing) setDefaultMaint(normalizeCosting(row.value).maintenancePct);
        }
      });
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  // After a sheet closes, re-read ONLY that sheet instead of all 500 rows
  // with their components JSON. A row that no longer exists (deleted) is
  // dropped; a new one is prepended (the grid is newest-created first); an
  // existing one is replaced in place so it never moves.
  const refreshRow = (id: string) => {
    supabase.from('costing_products').select(COLS).eq('id', id).maybeSingle()
      .then(({ data, error }) => {
        if (error) { addToast(friendlyError(error), 'error'); return; }
        setList(l => {
          const cur = l ?? [];
          if (!data) return cur.filter(p => p.id !== id);
          const row = data as CostingProduct;
          return cur.some(p => p.id === id) ? cur.map(p => (p.id === id ? row : p)) : [row, ...cur];
        });
      });
  };
  const closeSheet = (p: CostingProduct) => {
    setEditing(null);
    // Initial load still in flight: refreshRow would turn null into [] (a
    // false "Nothing costed yet" flash) or a lone [row]; only a full load()
    // is guaranteed to include a sheet saved after the first query ran.
    if (list === null) load(); else refreshRow(p.id);
  };
  // The open sheet owns one history entry, so the device Back returns to
  // this list (same as the sheet's Back button) instead of closing the tool.
  useBackClose(!!editing, () => { if (editing) closeSheet(editing); });
  // The header crumb ("Minis / Product Costing / FD-1") is set by the editor
  // itself, from the SKU as typed — so a new sheet reads its code as soon as
  // it is entered, not only after the first save.

  // A chip carries the line: the newest sheet using that sub donates its
  // unit and suppliers with rates (owner's call — chips auto-fill the
  // price; qty is left to type). The material code is NOT carried: it is
  // per design, so it stays blank for the user (owner's rule).
  // Both are walks over every line of every sheet — once per list change,
  // not once per render (the sheet's SKU crumb used to re-render this per
  // keystroke).
  const presets: SubPreset[] = useMemo(() => topSubs.map(n => {
    for (const p of list ?? []) for (const c of p.components) for (const s of c.subs) {
      if (s.name.trim().toUpperCase() === n.toUpperCase()) {
        return { name: s.name.trim(), unit: s.unit,
          suppliers: s.suppliers.filter(x => x.name.trim()).map(x => ({
            name: x.name.trim(), materialCode: '', rate: x.rate, selected: !!x.selected })) };
      }
    }
    return { name: n, unit: '', suppliers: [] };
  }), [topSubs, list]);
  // Everything typed on ANY sheet, offered back as dropdown suggestions —
  // one spelling per supplier keeps the purchase plan grouped correctly.
  const library = useMemo(() => withCommonTemplates(withTemplates(buildLibrary(list ?? []), list ?? []), commonSubs), [list, commonSubs]);

  const newSheet = () => {
    setEditingSaved(false);
    setEditing({
      id: crypto.randomUUID(), sku: '', image_url: null,
      maintenance_pct: defaultMaint, components: [blankComponent()], notes: '', selling_price: null, category: null,
    });
  };

  if (editing) {
    return (
      <CostingEditor key={editing.id} product={editing} saved={editingSaved} library={library} topSubs={presets} addToast={addToast}
        others={list ?? []} onOpenOther={id => { const o = list?.find(x => x.id === id); if (o) { setEditingSaved(true); setEditing(o); } }}
        onBack={() => closeSheet(editing)}
        onSaved={() => closeSheet(editing)} />
    );
  }

  const q = search.trim().toUpperCase();
  const shown = (list ?? []).filter(p => !q || p.sku.toUpperCase().includes(q));

  return (
    <div style={{ fontFamily: T.sans, color: T.tx }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search SKU…"
          style={{ ...S.fInput, flex: 1, minWidth: 160 }} />
        <button onClick={newSheet} style={{ ...S.btnPrimary, minHeight: 36 }}>+ New product costing</button>
      </div>

      {/* Natural ask engine (owner's spec): answers computed from the loaded
          costings, all suppliers shown - deterministic, nothing estimated. */}
      {list !== null && list.length > 0 && <AskBox products={list} />}

      {list === null && <div style={{ padding: 30, textAlign: 'center', fontSize: 12, color: T.tx3 }}>Loading…</div>}
      {list !== null && shown.length === 0 && (
        <div style={{ padding: 36, textAlign: 'center', color: T.tx3, fontSize: 12, lineHeight: 1.7 }}>
          {q ? 'No product costing matches that SKU.' : 'Nothing costed yet — tap "+ New product costing" to cost your first product: photo, components, suppliers with material codes, and a purchase plan for any quantity.'}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {shown.map(p => (
          <div key={p.id} onClick={() => { setEditingSaved(true); setEditing(p); }}
            style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 10, borderRadius: 10, border: `1px solid ${T.bd}`, background: 'rgba(255,255,255,0.02)', cursor: 'pointer' }}>
            <CostingThumb url={p.image_url} alt={p.sku} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: T.mono, fontSize: 13, fontWeight: 700, color: T.tx }}>{p.sku}</div>
              <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>
                {p.components.length} component{p.components.length === 1 ? '' : 's'} · <span style={{ color: T.ac2, fontFamily: T.mono }}>{money(totalCost(p.components, p.maintenance_pct))}</span>/pc
              </div>
            </div>
            {/* Duplicate: same components/photo, BLANK SKU - the unique
                index refuses a same-SKU save, so a fresh code is forced. */}
            <span onClick={e => { e.stopPropagation(); setEditingSaved(false); setEditing({ ...p, id: crypto.randomUUID(), sku: '' }); }}
              title="Duplicate this product costing" aria-label={`Duplicate ${p.sku}`}
              style={{ cursor: 'pointer', color: T.ac2, fontSize: 14, width: 40, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>⧉</span>
          </div>
        ))}
      </div>
    </div>
  );
}
