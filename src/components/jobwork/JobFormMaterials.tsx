// The job form's "Material given": the rows as typed (MaterialRows), the SKU's Fabric POs on an embroidery job,
// and what the costing sheet still offers. Once the job went out its material stays as it went (owner, 21 Dec 2026,
// "Lock the material"): the rows are shown, not edited, and the database refuses a change too.
import { T, S } from '../../lib/theme';
import MaterialRows from './MaterialRows';
import SkuFabricTable from './SkuFabricTable';
import { qty, unitShort, per } from './jobworkModel';
import type { MaterialDraft } from './jobworkApi';
import type { JobworkQtyUnit } from '../../types/database';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const given = (r: MaterialDraft) => (r.po_item_id ? r.send_qty : r.qty) ?? '';

export default function JobFormMaterials({ mats, setMats, sentOn, missing, chip, isEdit, fabricTable, sku, saved, jw, locked, suggestions, pieces, unit }: {
  mats: MaterialDraft[];
  setMats: (next: MaterialDraft[]) => void;
  /** The day the job first went out (an edit), else null. */
  sentOn: string | null;
  /** Costing materials not on the job yet, offered in one tap. */
  missing: MaterialDraft[];
  chip: (on: boolean) => React.CSSProperties;
  isEdit: boolean;
  /** An embroidery job not started from a PO lists the SKU's fabric POs. */
  fabricTable: boolean;
  sku: string;
  saved?: React.ComponentProps<typeof SkuFabricTable>['saved'];
  jw?: number;
  locked: Set<string>;
  suggestions: string[];
  pieces: string;
  unit: JobworkQtyUnit;
}) {
  const rows = mats.filter(m => m.name.trim());
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginBottom: 6 }}>
        <label style={{ ...S.fLabel, marginBottom: 0 }}>Material given</label>
        <span style={{ fontSize: 10, color: T.tx3 }}>{sentOn ? `went out ${day(sentOn)} — it can't be changed` : 'unit · quantity — a row for each TP'}</span>
        {!sentOn && missing.length > 0 && (isEdit || rows.length > 0) && <button type="button" className="jw-add" onClick={() => setMats([...rows, ...missing])} style={{ ...chip(false), marginLeft: 'auto' }}>+ {missing.length} from costing</button>}
      </div>
      {sentOn
        ? (rows.length
          ? <div style={{ border: `1px solid ${T.bd}`, borderRadius: T.rSm, overflow: 'hidden' }}>
              {rows.map((r, i) => (
                <div key={r.id ?? i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 12px', borderTop: i ? `1px solid ${T.bd}` : 'none', fontSize: 13 }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: T.tx }}>{r.name}</span>
                  <b style={{ fontFamily: T.mono, color: T.tx2, flexShrink: 0 }}>{given(r) ? `${qty(Number(given(r)))} ${unitShort(r.unit)}`
                    : Number(r.per_piece) > 0 ? `${qty(Number(r.per_piece))} ${unitShort(r.unit)} per ${per(unit)}` : unitShort(r.unit)}</b>
                </div>
              ))}
            </div>
          : <div style={{ fontSize: 12, color: T.tx3 }}>No material was given with this job.</div>)
        : <>
            {fabricTable && <SkuFabricTable sku={sku} mats={mats} onMats={setMats} saved={saved} jw={jw} />}
            <MaterialRows rows={mats} onChange={setMats} locked={locked} suggestions={suggestions} pieces={pieces} unit={unit} />
          </>}
    </div>
  );
}
