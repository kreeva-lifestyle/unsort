// The floor screens (owner, 8 Dec 2026: "start implementing flow as per the
// artifacts" — canvas "Flow floor entry on phone"). A floor sign-in (phone
// number + PIN) sees only this, and only the names that carry its number: one
// name opens straight away, several (a man who cuts and also does QC) are
// offered to pick from. Admin opens the same thing from Flow → Floor setup to
// see what any person sees. Everything shown comes from flow_floor_load(); the
// picture refreshes when the phone comes back to the front, and after every
// entry.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { T } from '../../../lib/theme';
import { retryImport } from '../../../lib/retryImport';
import { friendlyError } from '../../../lib/friendlyError';
import { useActiveRefetch } from '../../../hooks/useActiveRefetch';
import { floorLoad, floorPeople, floorRefusal, floorVia, type FloorData, type FloorWho } from './floorApi';
import { floorSaid, langOf, type Lang } from './floorWords';
import { Bar, Box, FONT, Ghost, Page } from './floorUi';
import FloorStart from './FloorStart';

// Floor phones stay open all day through deploys: a screen whose file a deploy renamed heals itself.
const TailorScreens = retryImport(() => import('./TailorScreens'));
const CutScreens = retryImport(() => import('./CutScreens'));
const QcScreens = retryImport(() => import('./QcScreens'));
const StockScreens = retryImport(() => import('./StockScreens'));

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

/** A refusal in both languages (nobody is chosen yet, so there is no one language to use), else the usual words. */
const why = (e: unknown) => (floorRefusal(e) ? `${floorSaid(e, 'hi')} · ${floorSaid(e, 'en')}` : friendlyError(e));

export default function FloorApp({ onExit, exitLabel, remember, pass }: {
  /** Leave the floor screens: log out (a floor sign-in) or go back to Flow (admin). */
  onExit: () => void; exitLabel: string;
  /** Keep the chosen name across reloads (a floor sign-in; not admin's look). */
  remember: boolean;
  /** A floor sign-in's pass. The names are then that number's own: a single one opens by itself, and leaving it is
   *  logging out. Without it (admin's look) everyone is listed. */
  pass?: string;
}) {
  const own = !!pass;
  const [people, setPeople] = useState<FloorWho[] | null>(null);
  const [who, setWho] = useState<FloorWho | null>(null);
  const [d, setD] = useState<FloorData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');

  // First of all: every call below goes through the pass (or, without one, straight to the functions as staff).
  useEffect(() => { floorVia(pass ?? null); return () => floorVia(null); }, [pass]);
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
      if (back) setWho(back); else if (own && list.length === 1) setWho(list[0]);
    }).catch(e => { if (alive) { setPeople([]); setError(why(e)); } });
    return () => { alive = false; };
  }, [remember, own, pass]);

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
  const out = () => {
    if (own && (people?.length ?? 0) <= 1) { onExit(); return; }   // one name: there is no list to go back to
    setWho(null); setSaid(''); setError(''); keep(null);
  };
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
