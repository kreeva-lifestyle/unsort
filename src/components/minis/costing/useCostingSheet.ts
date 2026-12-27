// The costing editor's state and every gated action, in one hook so the
// screen (CostingEditor + CostingRail + CostingSaveBar) is layout only.
// Rules that must survive any redesign: validation only at Save / before a
// document, with a tappable problem list; Purchase plan and Raise POs need
// "Pieces to make"; Raise POs needs a SAVED sheet; the master sheet's PRICE
// EXC GST locks the selling price; a failed attempt re-opens every folded
// component that holds a problem (errVersion) so a tapped error always
// finds its row.
import { useState, useEffect, useRef } from 'react';
import { supabase, currentUserId } from '../../../lib/supabase';
import { friendlyError } from '../../../lib/friendlyError';
import { useCrumb } from '../../../hooks/useBreadcrumb';
import { useProductCatalog, resolveSku } from '../../../hooks/useProductCatalog';
import {
  CostingProduct, CostingLibrary, CostingComponent, SheetProblem, blankComponent, totalCost,
  validateSheetDetailed, pruneBlank, num,
} from './costingModel';
import { canonicalizeNames } from './costingNames';
import { uploadProductPhoto } from './costingThumbs';
import { untouched, nameOnly, missingFromMaster, componentFor } from './masterIncludes';
import { matchMasterCategory } from './masterCategory';
import { sameComponent } from '../../../lib/componentNames';
import { withDefault, saveDefaultSupplier } from './supplierDefault';
import { costingTakenBy, dupProblem, dupError } from './costingDupes';
import { labelSubs, forgetKindEvidence, kindGaps, withKinds, type KindGap } from './costingKinds';
import type { SubKind } from './costingModel';

export type DocKind = 'sheet' | 'plan' | 'raise';
type Ask = (o: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;

export function useCostingSheet({ product, saved, library, categories, others, onSaved, addToast, ask }: {
  product: CostingProduct;
  /** Every saved sheet: a SKU one of them has is refused (one costing per design). */
  others: Pick<CostingProduct, 'id' | 'sku'>[];
  saved: boolean;
  library: CostingLibrary;
  /** Settings → Categories, for matching the master sheet's category. */
  categories: string[];
  onSaved: (p: CostingProduct) => void;
  addToast: (m: string, t?: string) => void;
  ask: Ask;
}) {
  const [p, setP] = useState<CostingProduct>(product);
  // Header crumb from the SKU as typed: "Minis / Product Costing / FD-1".
  useCrumb(p.sku.trim().toUpperCase() || 'New costing');
  const taken = costingTakenBy(p.sku, p.id, others);
  const [errors, setErrors] = useState<SheetProblem[]>([]);
  const [errVersion, setErrVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Owner's flow: pieces to make -> totals, purchase plan and POs use the same number.
  const [pieces, setPieces] = useState('');
  const [doc, setDoc] = useState<DocKind | null>(null);
  // The master sheet's PRICE EXC GST is the final selling price when it
  // exists (owner's rule): it fills the field, locks it, and is saved with
  // the sheet so the Price Projector and reports agree.
  const { index } = useProductCatalog();
  const masterHit = resolveSku(index, p.sku)?.product ?? null;
  const masterPrice = masterHit && masterHit.price_exc_gst != null && Number(masterHit.price_exc_gst) > 0 ? Number(masterHit.price_exc_gst) : null;
  useEffect(() => { if (masterPrice && num(p.selling_price ?? '') !== masterPrice) setP(prev => ({ ...prev, selling_price: masterPrice })); }, [masterPrice, p.selling_price]);
  // Same for the master sheet's CATEGORY when it names one of Settings →
  // Categories: it fills the box and locks it (owner, 21 Dec 2026).
  const masterCategory = matchMasterCategory(masterHit?.category, categories);
  useEffect(() => { if (masterCategory && p.category !== masterCategory) setP(prev => ({ ...prev, category: masterCategory })); }, [masterCategory, p.category]);
  // The master sheet's pieces for the SKU (owner: component = INCLUDES). A new
  // sheet nobody has typed on takes them as its main components, spelled as
  // the library spells them, and keeps taking them while the SKU is still
  // being typed (DRS1 → DRS17 → DRS177 each resolve); a name or line someone
  // typed ends that. A saved sheet, or one with its own, is offered what it lacks.
  const masterComps = masterHit?.includes ?? [];
  const auto = useRef<string[]>([]);
  useEffect(() => {
    if (saved) return;
    setP(prev => {
      if (!prev.components.every(c => untouched(c) || (nameOnly(c) && auto.current.some(n => sameComponent(n, c.name))))) return prev;
      const next = masterComps.map(n => componentFor(library, n));
      auto.current = next.map(c => c.name);
      return { ...prev, components: next.length > 0 ? next : [blankComponent()] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per resolved SKU
  }, [masterHit?.sku_norm, saved]);
  const missingComps = missingFromMaster(p.components, masterComps);
  const addMasterComp = (name: string) => setP(prev => ({ ...prev, components: [...prev.components, componentFor(library, name)] }));

  const patch = (q: Partial<CostingProduct>) => setP(prev => ({ ...prev, ...q }));
  const pcs = Math.floor(num(pieces));
  const total = totalCost(p.components, p.maintenance_pct);
  // Component indices named by the problems (cost-f-{ci} / cost-f-{ci}-{si}).
  const errorComps = new Set(errors.map(e => e.target.match(/^cost-f-(\d+)/)).filter(Boolean).map(m => Number(m![1])));

  const failValidation = (errs: SheetProblem[]) => {
    setErrors(errs);
    setErrVersion(v => v + 1);
    addToast(`${errs.length} thing${errs.length === 1 ? '' : 's'} to fix — tap one`, 'error');
    requestAnimationFrame(() => document.querySelector('[data-fx="cost-problems"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  /** Prune untouched lines, snap names to their one spelling, validate.
   *  Returns the cleaned components, or null after listing the problems. */
  const check = (src: CostingComponent[] = p.components): CostingComponent[] | null => {
    const comps = canonicalizeNames(pruneBlank(src), library);
    setP(prev => ({ ...prev, components: comps }));
    const errs = [...dupProblem(taken), ...validateSheetDetailed(p.sku, comps, p.category)];
    if (errs.length) { failValidation(errs); return null; }
    setErrors([]);
    return comps;
  };

  // Lines nobody could label: Save waits for the owner's picks (KindAsk), then runs again with them.
  const [kindAsk, setKindAsk] = useState<{ gaps: KindGap[]; comps: CostingComponent[] } | null>(null);
  const save = async (again?: unknown) => {
    if (saving) return;
    const comps = check(Array.isArray(again) ? again : undefined);
    if (!comps) return;
    setSaving(true);
    try {
      const uid = await currentUserId();
      const labelled = await labelSubs(comps); // Fabric / Material / Jobwork on every line (costingKinds)
      const gaps = kindGaps(labelled);
      if (gaps.length) { setP(prev => (prev.components === comps ? { ...prev, components: labelled } : prev)); setKindAsk({ gaps, comps: labelled }); setSaving(false); return; }
      const row = {
        id: p.id, sku: p.sku.trim().toUpperCase(), image_url: p.image_url,
        maintenance_pct: num(p.maintenance_pct), components: labelled,
        notes: p.notes, created_by: uid, updated_at: new Date().toISOString(),
        category: (p.category || '').trim(), attachments: p.attachments ?? [],
        selling_price: String(p.selling_price ?? '').trim() ? num(p.selling_price ?? '') : null,
      };
      const { error } = await supabase.from('costing_products').upsert(row);
      // Same SKU on another sheet (saved by someone meanwhile): the unique index refuses it - in plain words.
      if (error) throw (error.code === '23505' ? dupError(row.sku) : error);
      forgetKindEvidence(); setP(prev => (prev.components === comps ? { ...prev, components: labelled } : prev)); // an edit made while saving stays
      addToast(`${row.sku} saved`, 'success');
      onSaved({ ...p, sku: row.sku, components: labelled });
    } catch (e) { addToast(friendlyError(e), 'error'); }
    setSaving(false);
  };

  // Every document needs a valid sheet; the plan and Raise POs also need
  // pieces, and Raise POs needs a SAVED sheet (the POs link back to its id).
  const openDoc = (which: DocKind) => {
    if (which !== 'sheet' && !(pcs > 0)) { addToast('Enter "Pieces to make" first — the plan is calculated from it', 'error'); return; }
    if (which === 'raise' && !saved) { addToast('Save the costing first — the POs link back to it', 'error'); return; }
    if (!check()) return;
    setDoc(which);
  };

  // Delete lives INSIDE the open costing (owner's call) - the list cards
  // stay clean. Only offered for a costing that exists in the DB.
  const deleteCosting = async () => {
    if (deleting) return;
    if (!await ask({ title: `Delete product costing ${p.sku || product.sku}?`, confirmLabel: 'Delete', danger: true })) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('costing_products').delete().eq('id', p.id);
      if (error) throw error;
      addToast(`${p.sku || product.sku} deleted`, 'success');
      onSaved(p);
    } catch (e) { addToast(friendlyError(e), 'error'); }
    setDeleting(false);
  };

  const uploadImage = async (file: File | undefined) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      // Phone photos are 3-8 MB; resized + re-encoded BEFORE upload (~200 KB)
      // with a 112 px thumb for the list (costingThumbs.ts).
      const url = await uploadProductPhoto(p.id, file);
      patch({ image_url: url });
      addToast('Photo uploaded — remember to Save', 'success');
    } catch (e) { addToast(friendlyError(e), 'error'); }
    setUploading(false);
  };

  const patchComp = (i: number, next: CostingComponent) => setP(prev => ({ ...prev, components: prev.components.map((c, j) => (j === i ? next : c)) }));
  const addComp = () => setP(prev => ({ ...prev, components: [...prev.components, blankComponent()] }));
  const removeComp = (i: number) => setP(prev => ({ ...prev, components: prev.components.filter((_, j) => j !== i) }));
  // Raise POs → "Change vendor": the picked supplier becomes the default, saved straight away. A line that
  // combines one cloth for two components sends one pick per component.
  const pickSupplier = async (picks: Array<{ ci: number; si: number; k: number }>) => {
    const named = picks.flatMap(({ ci, si, k }) => {
      const comp = p.components[ci]; const sub = comp?.subs[si]; const sup = sub?.suppliers[k];
      return comp && sub && sup ? [{ ci, si, k, comp: comp.name, sub: sub.name, supplier: sup.name }] : [];
    });
    if (!named.length) return;
    const err = await saveDefaultSupplier(p.id, named);
    if (err) { addToast(friendlyError(err), 'error'); return; }
    setP(prev => ({ ...prev, components: named.reduce((c, n) => withDefault(c, n.ci, n.si, n.k), prev.components) }));
    addToast(`${named[0].sub.trim()}: ${named[0].supplier.trim()} is now the default vendor`, 'success');
  };

  return {
    p, patch, errors, errVersion, errorComps, saving, deleting, uploading, pieces, setPieces, pcs, total, masterPrice, masterCategory,
    doc, closeDoc: () => setDoc(null), save, openDoc, kindAsk, closeKindAsk: () => setKindAsk(null),
    answerKinds: (picks: Record<string, SubKind>) => { const c = kindAsk?.comps; setKindAsk(null); if (c) void save(withKinds(c, picks)); }, deleteCosting, uploadImage, patchComp, addComp, removeComp,
    masterComps, missingComps, addMasterComp, pickSupplier, taken,
  };
}
