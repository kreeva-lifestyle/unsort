// "फ़ाइलें" on a job (canvas boards "Tailor 5" / "Cutting 5"): the files
// admin attached to the pipeline and to this step — a size chart, a cutting
// layout, the design photo. A tap opens one. Nothing can be added or removed
// here; that is admin's, on the pipeline screen.
import { useEffect, useState } from 'react';
import { T } from '../../../lib/theme';
import { signedUrls, fileSize, isImage } from '../flowFiles';
import type { FlowAttachment } from '../../../types/flow';
import { floorFileUrls, type FloorFile, type FloorPipe } from './floorApi';
import { Box, Code, Head, Page, Primary, soft } from './floorUi';
import { Sect } from './floorParts';

export default function FloorFiles({ person, pipe, files, stepWord, backWord, onBack }: {
  /** Whose files these are: a floor phone's links are made for that person only. */
  person: string; pipe: FloorPipe; files: FloorFile[];
  /** "सिलाई" / "कटिंग" — whose file a step's file is. */
  stepWord: string; backWord: string; onBack: () => void;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const key = files.map(f => f.path).join('|');
  useEffect(() => {
    let alive = true;
    if (!files.length) return;
    // A floor phone is signed out, so its links come from the flow-files function; staff ask Storage as everywhere else.
    floorFileUrls(person, files.map(f => f.path)).then(u => u ?? signedUrls(files as unknown as FlowAttachment[]))
      .then(u => { if (alive) setUrls(u); }).catch(() => { if (alive) setError('फ़ाइलें नहीं खुल पाईं। इंटरनेट देखकर फिर कोशिश करें।'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <Page>
      <Head onBack={onBack} lang="hi" title="फ़ाइलें" sub={<><Code n={pipe.flow_number} sku={pipe.sku || pipe.title} /> · एडमिन ने लगाई हैं</>} />
      <Sect>लगी हुई फ़ाइलें</Sect>
      {error && <Box tone="err">{error}</Box>}
      {files.length === 0 && <Box tone="plain">इस काम पर कोई फ़ाइल नहीं लगी है।</Box>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {files.map(f => (
          <a key={f.id} href={urls[f.path]} target="_blank" rel="noopener noreferrer" aria-disabled={!urls[f.path]}
            style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '8px 12px', borderRadius: T.rLg, background: T.glass1, border: `1px solid ${T.bd}`, color: T.tx, textDecoration: 'none', pointerEvents: urls[f.path] ? 'auto' : 'none', opacity: urls[f.path] ? 1 : 0.6 }}>
            {isImage(f) && urls[f.path]
              ? <img src={urls[f.path]} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
              : <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 8, background: T.s3, color: T.tx2, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(f.name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase()}</span>}
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
              <span style={{ fontSize: 12, color: T.tx2 }}>{[f.step_id ? `${stepWord} की फ़ाइल` : 'ऑर्डर की फ़ाइल', fileSize(f.size)].filter(Boolean).join(' · ')}</span>
            </span>
          </a>
        ))}
      </div>
      <span style={soft}>खोलने के लिए फ़ाइल दबाएँ। फ़ाइल सिर्फ़ एडमिन जोड़ या हटा सकता है।</span>
      <div style={{ marginTop: 'auto' }}><Primary onClick={onBack}>{backWord}</Primary></div>
    </Page>
  );
}
