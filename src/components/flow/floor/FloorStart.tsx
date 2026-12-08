// "Who is signing in?" (canvas board "Start · pick a person"): names with
// their kind; a tap opens that person's own screen. A floor sign-in sees the
// names that carry its phone number (it only gets here with more than one);
// admin's look at the floor screens lists everyone. The line under each name
// is in the language that person reads.
import { T, alpha } from '../../../lib/theme';
import type { FloorKind } from '../../../types/flow';
import type { FloorWho } from './floorApi';
import { KIND_LABEL } from './floorWords';
import { Bar, Box, Ghost, KIND_COLOR, Page, Pill, soft, SORA } from './floorUi';

const DOES: Record<FloorKind, string> = { tailor: 'देखें क्या सिलना है', cutting: 'जो काटा वह लिखें', qc: 'सही पीस गिनें', stock: 'adds lots to stock' };

export default function FloorStart({ people, error, onPick, onExit, exitLabel }: {
  people: FloorWho[] | null; error: string; onPick: (p: FloorWho) => void; onExit: () => void; exitLabel: string;
}) {
  return (<>
    <Bar lang="en" />
    <Page>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: T.tx3, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Sign in</span>
        <h1 style={{ margin: 0, fontFamily: SORA, fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>Who is signing in?</h1>
        <span style={soft}>अपना नाम दबाएँ · Tap your name. Each person lands on their own screen.</span>
      </div>
      {error && <Box tone="err">{error}</Box>}
      {people === null && !error && <div className="spinner" style={{ margin: '30px auto' }} />}
      {people?.length === 0 && !error && <Box tone="plain">No Flow people yet. Admin adds them in Flow → Floor setup → Flow people. · एडमिन ने अभी कोई नाम नहीं जोड़ा है।</Box>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {people?.map(p => (
          <button key={p.id} type="button" onClick={() => onPick(p)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '10px 14px', borderRadius: T.rLg, background: T.glass1, border: `1px solid ${T.bd}`, color: T.tx, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
            <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 20, background: alpha(KIND_COLOR[p.kind], 0.16), color: KIND_COLOR[p.kind], display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SORA, fontSize: 16, fontWeight: 700, flexShrink: 0 }}>{p.name.trim().charAt(0).toUpperCase()}</span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flexGrow: 1 }}>
              <span style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <span style={{ fontSize: 12, color: T.tx2 }}>{DOES[p.kind]}</span>
            </span>
            <Pill color={KIND_COLOR[p.kind]}>{KIND_LABEL[p.kind][p.kind === 'stock' ? 'en' : 'hi']}</Pill>
          </button>
        ))}
      </div>
      <span style={{ ...soft, fontSize: 11, color: T.tx3 }}>Tailors, the cutting master, QC and ready stock see only Flow, and only their own part of it.</span>
      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'center' }}>
        <Ghost onClick={onExit}>{exitLabel}</Ghost>
      </div>
    </Page>
  </>);
}
