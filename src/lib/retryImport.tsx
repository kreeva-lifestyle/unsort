// Lazy chunk loading that heals itself. Used by App.tsx for every page, by the
// Minis hub for every tool, and by the Jobwork, Purchase Orders and Flow
// sheets, so a part costs its own chunk only when it is opened.
//
// When a chunk does not load, the site is first asked straight from the page:
//  - It does not answer (or the phone is offline): a reload cannot fetch
//    anything either and would only wipe what is typed on every mounted tab
//    (a half-filled form, an imported sheet). The "couldn't load" screen is
//    shown; its Reload button is there for when the connection returns.
//  - It answers: the chunk's own file is asked for, past every cache (its name
//    is read from the loader's built code, "./Jobwork-DxMz7Sby.js"):
//     · it is there: one reload opens it. The ask also replaced any stale or
//       failed copy the browser kept, so the reload does not meet the error again.
//     · it is not there, and the site now has a newer build: a deploy renamed
//       the chunks under a tab left open; the reload brings the new names.
//     · it is not there, and this IS the newest build: the deploy is still
//       spreading (error log 16 Dec: an iPhone 51 s after a deploy spent three
//       reloads in two seconds, the last ones on the new build, and gave up).
//       The page says the new version is on its way, asks again every 5 s for
//       up to 3 minutes, and reloads the moment the file is there.
//  - Reloads are capped at 3 in 2 minutes, each stamped in sessionStorage
//    first; where that cannot be written no reload is made, so a page can
//    never loop. After that, once: the page is reloaded without the service
//    worker and its chunk cache (error log 21 Nov and 9 Dec: an iPhone on the
//    newest build could not load a page twice in a row); main.tsx leaves the
//    worker off for half an hour. Then the "couldn't load" screen.
import { lazy, useEffect, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { T, S } from './theme';
import { logError } from './errorLogger';

export const ChunkErrorScreen = () => (
  <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
    <div style={{ textAlign: 'center', maxWidth: 360 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.tx, fontFamily: T.sora, marginBottom: 8 }}>Couldn't load this page</div>
      <p style={{ color: T.tx3, fontSize: 11, marginBottom: 16, lineHeight: 1.5 }}>Check your internet connection, then reload. If it keeps happening, a new version may still be deploying — wait a minute and try again.</p>
      <button onClick={() => window.location.reload()} style={{ ...S.btnPrimary, padding: '7px 18px', fontSize: 11, minHeight: 44 }}>Reload</button>
    </div>
  </div>
);

const RELOADS = 'chunkReloads', WORKER_OFF = 'chunkSwResetAt';
const ASSET_CACHE = 'dailyoffice-assets-v1';   // the chunk cache of public/sw.js
const WORKER_OFF_MS = 30 * 60_000, RELOAD_WINDOW_MS = 2 * 60_000, MAX_RELOADS = 3;
const WAIT_MS = 3 * 60_000, ASK_EVERY_MS = 5000;
const since = (key: string) => { try { return Date.now() - (Number(sessionStorage.getItem(key)) || 0); } catch { return Infinity; } };
const mark = (key: string) => { try { sessionStorage.setItem(key, String(Date.now())); return true; } catch { return false; } };
const wait = (ms: number) => new Promise<void>(res => setTimeout(res, ms));
const reloadNow = () => { window.location.reload(); return new Promise<never>(() => {}); };

/** Stamp one more reload, if fewer than three were made in the last two minutes. */
function stampReload(): boolean {
  try {
    const kept = JSON.parse(sessionStorage.getItem(RELOADS) || '[]');
    const recent = (Array.isArray(kept) ? kept : []).filter((t: unknown) => typeof t === 'number' && Date.now() - t < RELOAD_WINDOW_MS);
    if (recent.length >= MAX_RELOADS) return false;
    sessionStorage.setItem(RELOADS, JSON.stringify([...recent, Date.now()]));
    return true;
  } catch { return false; }
}

/** True for half an hour after the loader reloaded the page without its service worker. */
export const workerSwitchedOff = () => since(WORKER_OFF) < WORKER_OFF_MS;

/** A fetch that gives up after `ms`; any trouble resolves to null. */
async function ask(url: string, init: RequestInit, ms: number): Promise<Response | null> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { ...init, signal: c.signal }); } catch { return null; } finally { clearTimeout(t); }
}

/** The site, asked straight from the page. The service worker leaves every
 *  request that is not a GET alone, so this HEAD shows whether the network or
 *  the worker is what failed. Any answer below 500 counts. */
const siteAnswers = async () => ((await ask(`/index.html?probe=${Date.now()}`, { method: 'HEAD', cache: 'no-store' }, 5000))?.status ?? 500) < 500;

/** The chunk a loader imports: from its built code ("./Jobwork-DxMz7Sby.js"), or
 *  from the browser's message where it names the file (Chrome). Null in development. */
function chunkOf(fn: () => unknown, message: string): string | null {
  const own = String(fn).match(/import\(\s*[`'"]\.\/([\w.-]+\.js)[`'"]\s*\)/);
  if (own) return `/assets/${own[1]}`;
  return message.match(/\/assets\/[\w.-]+\.js/)?.[0] ?? null;
}

/** Is the chunk's file on the site now? Asked past the browser's cache; `reload`
 *  also puts the fresh copy in place of a stale or failed one it kept. */
async function chunkThere(url: string): Promise<boolean> {
  const r = await ask(url, { cache: 'reload' }, 8000);
  return !!r?.ok && /javascript/.test(r.headers.get('content-type') || '');
}

/** Does the site now serve a newer build than this page runs (another main script in index.html)? */
async function newerBuild(): Promise<boolean> {
  const mine = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src');
  if (!mine) return false;
  const r = await ask(`/index.html?build=${Date.now()}`, { cache: 'no-store' }, 5000);
  const live = r?.ok ? (await r.text().catch(() => '')).match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1] : undefined;
  return !!live && live !== mine;
}

/** Unregister the service worker and drop its chunk cache. Never waited on for more than a few seconds. */
async function switchWorkerOff(): Promise<void> {
  const work = (async () => {
    try { await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister())); } catch { /* nothing registered */ }
    try { await caches.delete(ASSET_CACHE); } catch { /* no cache storage */ }
  })();
  await Promise.race([work, wait(4000)]);
}

/** Shown while a deploy is still spreading: asks for the chunk every few
 *  seconds and reloads the moment it is there (or when a newer build lands);
 *  after three minutes, the "couldn't load" screen and an error log line. */
function WaitForChunk({ url, Fallback }: { url: string; Fallback: ComponentType }) {
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    let live = true, timer = 0;
    const start = Date.now();
    const tick = async () => {
      const ready = await chunkThere(url) || await newerBuild();
      if (!live) return;
      if (ready) { if (stampReload()) void reloadNow(); else setGaveUp(true); return; }
      if (Date.now() - start > WAIT_MS) {
        void logError(new Error(`chunk load failed (newest build, its file still missing after 3 minutes, showing fallback): ${url}`), 'manual');
        setGaveUp(true);
        return;
      }
      timer = window.setTimeout(tick, ASK_EVERY_MS);
    };
    timer = window.setTimeout(tick, ASK_EVERY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [url]);
  if (gaveUp) return <Fallback />;
  return (
    <div role="status" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.tx, fontFamily: T.sora, marginBottom: 8 }}>Opening the new version…</div>
        <p style={{ color: T.tx3, fontSize: 11, marginBottom: 16, lineHeight: 1.5 }}>The app was just updated and this page is still on its way. It opens by itself in a moment.</p>
        <button onClick={() => window.location.reload()} style={{ ...S.btnGhost, padding: '7px 18px', fontSize: 11, minHeight: 44 }}>Reload now</button>
      </div>
    </div>
  );
}

// `Fallback` replaces the generic screen (Playbook's offers a way back to DailyWork).
export function retryImport<C extends ComponentType<any>>(fn: () => Promise<{ default: C }>, Fallback: ComponentType = ChunkErrorScreen): LazyExoticComponent<C> {
  return lazy(() => fn().catch(async (err: unknown) => {
    // A stand-in screen takes no props; the page's own props are simply not used.
    const show = (screen: ComponentType) => ({ default: screen as unknown as C });
    if (!navigator.onLine) return show(Fallback);
    // The browser's message names the chunk (Chrome) or just says the import
    // failed (Safari); either way Settings → Error Logs shows WHICH page
    // failed on WHICH build and what was done about it, instead of a silent
    // "couldn't open" on a phone. A reload that works is not an error.
    const m = err instanceof Error ? err.message : String(err);
    if (!await siteAnswers()) {
      void logError(new Error(`chunk load failed (the site does not answer from this device, showing fallback): ${m}`), 'manual');
      return show(Fallback);
    }
    const url = chunkOf(fn, m), name = url ? ` [${url}]` : '';
    if (url && !await chunkThere(url) && !await newerBuild()) return show(() => <WaitForChunk url={url} Fallback={Fallback} />);
    if (stampReload()) return reloadNow();
    if (navigator.serviceWorker?.controller && !workerSwitchedOff() && mark(WORKER_OFF)) {
      await Promise.race([logError(new Error(`chunk load failed (reloads did not help though the site answers: reloading without the offline copy): ${m}${name}`), 'manual'), wait(1500)]);
      await switchWorkerOff();
      return reloadNow();
    }
    void logError(new Error(`chunk load failed (already reloaded, showing fallback): ${m}${name}`), 'manual');
    return show(Fallback);
  }));
}
