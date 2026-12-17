// Myntra File Convertor (Minis, owner 2026-12-17): upload Myntra's new settlement file (its
// forward_settled and reverse_settled sheets) and download the two files in the old format,
// PG FORWARD_<MONTH>.xlsx and PG REVERSE_<MONTH>.xlsx, one sheet each. The conversion runs here on
// the phone or computer (myntraBuild.ts); nothing is uploaded or saved. Notes under the files say
// what the owner should look at (orders Myntra split oddly, money settled outside the month…).
import { useRef, useState } from 'react';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { downloadFile } from '../../../lib/downloadFile';
import { MAX_FILE_BYTES } from './myntraRead';
import { convertMyntra, type MyntraFile, type MyntraResult } from './myntraBuild';

type AddToast = (msg: string, type?: string) => void;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const money = (v: number) => `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n: number) => n.toLocaleString('en-IN');
const errBox: React.CSSProperties = { background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginTop: 12 };
const touch: React.CSSProperties = { minHeight: 44 };
/** "June 2026" */
const monthLabel = (r: MyntraResult) => `${r.month.name[0]}${r.month.name.slice(1).toLowerCase()} ${r.month.month.slice(0, 4)}`;

export default function MyntraConvertor({ addToast }: { addToast: AddToast }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const [result, setResult] = useState<MyntraResult | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true); setError(''); setResult(null); setSource(file.name);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('This file is over 30 MB — is it the right one?');
      const res = await convertMyntra(new Uint8Array(await file.arrayBuffer()));
      setResult(res);
      addToast(`Converted ${res.files.map(f => `${count(f.orders)} ${f.kind === 'fwd' ? 'sales' : 'returns'}`).join(' and ')} for ${monthLabel(res)}`, 'success');
    } catch (e) {
      const msg = friendlyError(e);
      setError(msg); addToast(msg, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const save = async (f: MyntraFile) => {
    if (saving) return;
    setSaving(f.name);
    try {
      const ok = await downloadFile(new Blob([f.bytes as BlobPart], { type: XLSX_MIME }), f.name);
      addToast(ok ? `${f.name} saved` : 'Nothing was saved', ok ? 'success' : 'info');
    } catch (e) { addToast(friendlyError(e), 'error'); }
    finally { setSaving(null); }
  };

  const reset = () => { setResult(null); setError(''); setSource(''); };

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700, fontFamily: T.sora, color: T.tx }}>Myntra File Convertor</div>
        <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>Myntra’s new settlement file in — PG FORWARD and PG REVERSE out, in the old format, one sheet each.</div>
      </div>
      <section aria-label="Myntra File Convertor" style={{ ...S.card, maxWidth: 680 }}>
        <input ref={input} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1}
          onChange={e => pick(e.target.files?.[0])} />
        {!result && (
          <div>
            <button type="button" onClick={() => input.current?.click()} disabled={busy}
              style={{ ...S.btnPrimary, ...touch, pointerEvents: busy ? 'none' : 'auto', opacity: busy ? 0.5 : 1 }}>
              {busy ? 'Converting…' : 'Choose Myntra file'}
            </button>
            <div style={{ fontSize: 11, color: T.tx3, marginTop: 10, lineHeight: 1.5 }}>
              {busy && source ? `Reading ${source}…` : 'The .xlsx Myntra gives, with its forward_settled and reverse_settled sheets. It is converted on this device; nothing is uploaded or saved.'}
            </div>
          </div>
        )}
        {result && (
          <div>
            <div style={{ fontSize: 12, color: T.tx2, marginBottom: 12, overflowWrap: 'anywhere' }}>
              <span style={{ color: T.tx, fontWeight: 600 }}>{monthLabel(result)}</span> · {result.month.days.length} settlement days · from {source}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {result.files.map(f => (
                <div key={f.kind} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: 12, border: `1px solid ${T.bd}`, borderRadius: T.r, background: T.glass2 }}>
                  <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: T.tx, fontFamily: T.sora }}>{f.name}</div>
                    <div style={{ fontSize: 11, color: T.tx3, marginTop: 3 }}>
                      {count(f.orders)} {f.kind === 'fwd' ? 'sales' : 'returns'} · settled <span style={{ fontFamily: T.mono, color: T.tx2 }}>{money(f.settled)}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => save(f)} disabled={!!saving}
                    style={{ ...S.btnPrimary, ...touch, pointerEvents: saving ? 'none' : 'auto', opacity: saving && saving !== f.name ? 0.5 : saving ? 0.7 : 1 }}>
                    {saving === f.name ? 'Saving…' : 'Download'}
                  </button>
                </div>
              ))}
            </div>
            {result.notes.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={S.fLabel}>Check</div>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: T.tx2, lineHeight: 1.55 }}>
                  {result.notes.map(n => <li key={n} style={{ marginBottom: 4 }}>{n}</li>)}
                </ul>
              </div>
            )}
            <div style={{ fontSize: 11, color: T.tx3, marginTop: 12, lineHeight: 1.5 }}>
              order_line_id, sku_code and return_id stay empty: Myntra’s new file does not have them.
            </div>
            <button type="button" onClick={reset} style={{ ...S.btnGhost, ...touch, marginTop: 12 }}>Convert another file</button>
          </div>
        )}
        {error && <div role="alert" style={errBox}>{error}</div>}
      </section>
    </div>
  );
}
