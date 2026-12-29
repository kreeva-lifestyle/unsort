// Add Item: what a typed SKU fills in (owner, 29 Dec 2026: "First option is to enter SKU and then Category
// and all"). The category: the one the SKU's pieces in Inventory are filed under, else its spare parts',
// else the master sheet's (skuFacts, shared with Add Spare Part). The size: itemSizeChoice. A category or
// size the person picks stays for that SKU; a new SKU fills again. Editing a saved line fills nothing: its
// category is fixed and its size stays as saved unless the person changes it.
import { useEffect, useState } from 'react';
import { useProductCatalog, resolveSku } from '../../hooks/useProductCatalog';
import { skuFacts, type SkuFacts, type CategorySource } from './spareFromSku';
import { itemSizeChoice } from './itemFormModel';

export function useItemSkuFill({ sku, editing, savedSize, productId, parts, size, categories, setCategory, setSize }: {
  sku: string;
  editing: boolean;
  savedSize: string;
  productId: string;
  parts: string[];
  size: string;
  categories: { id: string; name: string }[];
  setCategory: (id: string) => void;
  setSize: (s: string) => void;
}) {
  const { index } = useProductCatalog();
  const hit = resolveSku(index, sku);                       // the design in the master sheet, and a size typed after it
  const base = hit ? hit.product.sku_norm : sku.trim();     // DRS200-M → DRS200
  const key = base.toUpperCase();
  const [facts, setFacts] = useState<SkuFacts | null>(null);
  const [catPickedFor, setCatPickedFor] = useState<string | null>(null);   // the SKU the person picked the category for
  const [catAutoFor, setCatAutoFor] = useState<string | null>(null);       // the SKU whose category was filled in
  const [sizeAuto, setSizeAuto] = useState(!editing);                      // false once the person picks a size
  const now = facts && facts.key === key ? facts : null;
  const choice = itemSizeChoice(parts, hit?.product, hit?.size ?? null, editing ? savedSize : '');

  // Once the SKU settles: what it says about the category.
  useEffect(() => {
    if (editing || key.length < 3) return;
    let alive = true;
    const t = setTimeout(() => { void skuFacts(base, hit?.product, categories, 'Add item').then(f => { if (alive) setFacts(f); }); }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [editing, key, base, hit?.product, categories]);
  // The SKU's category goes in, unless the person picked one for this same SKU; one filled in for another
  // SKU goes when this SKU says nothing.
  useEffect(() => {
    if (editing || !now || catPickedFor === key) return;
    if (now.productId) { if (now.productId !== productId) setCategory(now.productId); if (catAutoFor !== key) setCatAutoFor(key); }
    else if (catAutoFor && catAutoFor !== key) { setCategory(''); setCatAutoFor(null); }
  }, [editing, now, key, catPickedFor, productId, catAutoFor, setCategory]);
  // The size: the only one there is (Dupatta's N/A); else, until the person picks one, what the design or the
  // SKU says (or none); a size picked by hand, or saved on the line, stays while it fits.
  const opts = choice.options.join('|');
  useEffect(() => {
    const want = choice.options.length === 1 ? choice.options[0] : sizeAuto ? (choice.pick ?? '') : choice.options.includes(size) ? size : '';
    if (size !== want) setSize(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `opts` stands for the options
  }, [choice.pick, opts, sizeAuto, size, setSize]);

  const catFrom: CategorySource | null = now?.productId && now.productId === productId && catPickedFor !== key ? now.source : null;
  return {
    design: hit?.product,
    options: choice.options,
    catFrom,
    sizeWhy: size && (choice.options.length === 1 || size === choice.pick) ? choice.why : '',
    pickCategory: (id: string) => { setCatPickedFor(key); setCategory(id); },
    pickSize: (s: string) => { setSizeAuto(false); setSize(s); },
    /** A new SKU: a size picked for the last one gives way to what this one says. */
    skuTyped: () => { if (!editing) setSizeAuto(true); },
  };
}
