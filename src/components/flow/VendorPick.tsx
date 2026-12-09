// "Who does it" on a purchase order or job work step (owner, 9 Dec 2026: "You
// need to load list of contact who have been linked for that design number.
// Only those name should be shown. … User cannot enter name manually"). A
// linked step shows its order's vendor — the database keeps it. A step with
// no order yet offers the contacts that have a purchase order / job work for
// the pipeline's design, and nothing can be typed. A name saved before this
// rule that is not among them stays shown, marked, until another is chosen.
import { T, S } from '../../lib/theme';
import { useSkuFinds } from './skuFinds';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const hint: React.CSSProperties = { fontSize: 11, color: T.tx3, lineHeight: 1.5, marginTop: 4 };

export default function VendorPick({ kind, sku, linked, value, onChange }: {
  kind: 'po' | 'jobwork';
  /** The pipeline's design. */
  sku: string | null;
  /** The step is linked to an order: the name is the order's. */
  linked: boolean;
  value: string;
  onChange: (name: string | null) => void;
}) {
  const { real, key, finds, error } = useSkuFinds(linked ? null : sku);
  const noun = kind === 'po' ? 'purchase order' : 'job work', who = kind === 'po' ? 'vendor' : 'job worker';
  if (linked) return (
    <div>
      <div id="fs-who" role="group" aria-label="Who does it" style={{ display: 'flex', alignItems: 'center', minHeight: 36, fontSize: 13, color: T.tx, overflowWrap: 'anywhere' }}>{value || '—'}</div>
      <div style={{ ...hint, marginTop: 0 }}>From the linked {noun}.</div>
    </div>
  );
  const names = [...new Map((finds?.orders ?? []).filter(o => o.kind === kind && o.vendor.trim()).map(o => [o.vendor.trim().toLowerCase(), o.vendor.trim()])).values()]
    .sort((a, b) => a.localeCompare(b));
  const hit = names.find(n => same(n, value)), odd = !!value.trim() && !hit;
  return (
    <div>
      <select id="fs-who" value={hit ?? value} onChange={e => onChange(e.target.value || null)} style={S.fInput}>
        <option value="">Choose the {who}</option>
        {odd && <option value={value}>{value} · not linked to this design</option>}
        {names.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
      <div style={{ ...hint, color: error ? T.re : odd ? T.yl : T.tx3 }}>
        {error ? error
          : !sku ? `Give the pipeline its SKU first: this list is the contacts with a ${noun} for that design.`
          : !real ? `${key} is not in the master sheet, so its ${noun}s cannot be looked up.`
          : !finds ? `Looking for the contacts with a ${noun} for ${key}…`
          : odd ? `${value} has no ${noun} for ${key}. Choose a name from the list, or link the order above.`
          : names.length ? `The contacts that have a ${noun} for ${key}. Linking the order above fills this in by itself.`
          : `No ${noun} for ${key} yet. Raise it in ${kind === 'po' ? 'Purchase Orders' : 'Jobwork'}, then link it above.`}
      </div>
    </div>
  );
}
