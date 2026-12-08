// The floor screens (owner, 8 Dec 2026: "start implementing flow as per the
// artifacts" — canvas "Flow floor entry on phone"). A floor login sees only
// this: "Who is signing in?", then that person's own screens. Admin opens the
// same thing from Flow → Flow people to see what a person sees. The phone
// remembers who signed in until they tap sign out. Everything shown comes
// from flow_floor_load(); the picture refreshes when the phone comes back to
// the front, and after every entry.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { T } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useActiveRefetch } from '../../../hooks/useActiveRefetch';
import { floorLoad, floorPeople, type FloorData, type FloorWho } from './floorApi';
import { floorSaid, langOf, type Lang } from './floorWords';
import { Bar, Box, FONT, Ghost, Page } from './floorUi';
import FloorStart from './FloorStart';

const TailorScreens = lazy(() => import('./TailorScreens'));
const CutScreens = lazy(() => import('./CutScreens'));
const QcScreens = lazy(() => import('./QcScreens'));
const StockScreens = lazy(() => import('./StockScreens'));

/** What every person's screens get: the picture, a way to act, and the way out. */
export interface Ctx {
  d: FloorData; lang: Lang; busy: boolean;
  /** What the last action said when it failed ('' = nothing). */
  said: string; setSaid: (s: string) => void;
  /** Run one entry; the screens show the fresh picture it answers with. null = it failed (and `said` says why). */
  run: (fn: () => Promise<FloorData>) => Promise<FloorData | null>;
  out: () => void;
}
const KEY = 'do.floor.who';
const kept = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const keep = (id: string | null) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private mode: just not remembered */ } };

export default function FloorApp({ onExit, exitLabel, remember }: {
  /** Leave the floor screens: log this phone out (a floor login) or go back to Flow (admin). */
  onExit: () => void; exitLabel: string;
  /** Keep the signed-in person across reloads (a floor phone; not admin's look). */
  remember: boolean;
}) {
  const [people, setPeople] = useState<FloorWho[] | null>(null);
  const [who, setWho] = useState<FloorWho | null>(null);
  const [d, setD] = useState<FloorData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');

  useEffect(() => {
    // The Hindi screens need a Devanagari face; loaded here so the rest of the app does not carry it.
    if (!document.getElementById('floor-font')) {
      const l = document.createElement('link');
      l.id = 'floor-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap';
      document.head.appendChild(l);
    }
    let alive = true;
    floorPeople().then(list => {
      if (!alive) return;
      setPeople(list);
      const back = remember ? list.find(p => p.id === kept()) : undefined;
      if (back) setWho(back);
    }).catch(e => { if (alive) { setPeople([]); setError(friendlyError(e)); } });
    return () => { alive = false; };
  }, [remember]);

  const load = useCallback((id: string) => floorLoad(id).then(x => { setD(x); setError(''); }).catch(e => setError(friendlyError(e))), []);
  useEffect(() => { if (who) void load(who.id); else setD(null); }, [who, load]);
  useActiveRefetch(true, () => { if (who && !busy) void load(who.id); });
  // A phone left open on a table: the picture is read again every minute while it is on screen, so a job that has
  // opened (or a count someone else entered) shows without anyone touching it.
  const saving = useRef(false);
  useEffect(() => {
    if (!who) return;
    const t = window.setInterval(() => { if (document.visibilityState === 'visible' && !saving.current) void load(who.id); }, 60_000);
    return () => window.clearInterval(t);
  }, [who, load]);

  const pick = (p: FloorWho) => { setSaid(''); setError(''); setWho(p); if (remember) keep(p.id); };
  const out = () => { setWho(null); setSaid(''); setError(''); keep(null); };
  const lang: Lang = who ? langOf(who.kind) : 'en';
  // The lock is a ref, not the `busy` state: two quick taps land before the screen has drawn the disabled button.
  const run: Ctx['run'] = async fn => {
    if (saving.current) return null;
    saving.current = true; setBusy(true); setSaid('');
    try { const x = await fn(); setD(x); return x; }
    catch (e) { setSaid(floorSaid(e, lang)); return null; }
    finally { saving.current = false; setBusy(false); }
  };

  const Screens = !who ? null : who.kind === 'tailor' ? TailorScreens : who.kind === 'cutting' ? CutScreens : who.kind === 'qc' ? QcScreens : StockScreens;
  return (
    <div lang={lang} style={{ position: 'fixed', inset: 0, zIndex: 150, background: T.bg, color: T.tx, fontFamily: FONT, lineHeight: 1.4, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 430, height: '100%', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)', boxSizing: 'border-box', borderLeft: `1px solid ${T.bd}`, borderRight: `1px solid ${T.bd}` }}>
        {!who && <FloorStart people={people} error={error} onPick={pick} onExit={onExit} exitLabel={exitLabel} />}
        {who && <>
          <Bar name={who.name} kind={who.kind} lang={lang} onOut={out} />
          {d && Screens
            ? <Suspense fallback={<Page><div className="spinner" style={{ margin: '40px auto' }} /></Page>}><Screens ctx={{ d, lang, busy, said, setSaid, run, out }} /></Suspense>
            : <Page>
                {error ? <><Box tone="err">{lang === 'hi' ? `नहीं खुल पाया। (${error})` : error}</Box><Ghost onClick={() => void load(who.id)} wide>{lang === 'hi' ? 'फिर कोशिश करें' : 'Try again'}</Ghost></>
                  : <div className="spinner" style={{ margin: '40px auto' }} />}
              </Page>}
        </>}
      </div>
    </div>
  );
}
