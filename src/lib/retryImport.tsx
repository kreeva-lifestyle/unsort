// Lazy chunk loading that heals itself. Used by App.tsx for every page and by
// the Minis hub for every tool, so a tool costs its own chunk only when tapped.
//
// When a chunk does not load, the site is first asked straight from the page:
//  - It does not answer (or the phone is offline): a reload cannot fetch
//    anything either and would only wipe what is typed on every mounted tab
//    (a half-filled form, an imported sheet). The "couldn't load" screen is
//    shown; its Reload button is there for when the connection returns.
//  - It answers: one reload. A fresh deploy renames the hashed chunks, so a
//    tab left open through several deploys 404s on its next page, and the
//    reload brings the new names.
//  - It answers and that reload did not help: what failed is the service
//    worker, or the copy of the app it keeps. Error log 21 Nov and 9 Dec: an
//    iPhone on the NEWEST build could not load a page twice in a row, while
//    its report reached the server. The page is reloaded once more without
//    the worker and without its chunk cache; main.tsx leaves the worker off
//    for half an hour and registers it again after that.
// Every reload is stamped in sessionStorage; where that cannot be written no
// reload is made, so a page can never loop.
import { lazy, type ComponentType } from 'react';
import { T, S } from './theme';
import { logError } from './errorLogger';

export const ChunkErrorScreen = () => (
  <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
    <div style={{ textAlign: 'center', maxWidth: 360 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.tx, fontFamily: T.sora, marginBottom: 8 }}>Couldn't load this page</div>
      <p style={{ color: T.tx3, fontSize: 11, marginBottom: 16, lineHeight: 1.5 }}>Check your internet connection, then reload. If it keeps happening, a new version may still be deploying — wait a minute and try again.</p>
      <button onClick={() => window.location.reload()} style={{ ...S.btnPrimary, padding: '7px 18px', fontSize: 11 }}>Reload</button>
    </div>
  </div>
);

const RELOADED = 'chunkReloadedAt', WORKER_OFF = 'chunkSwResetAt';
const ASSET_CACHE = 'dailyoffice-assets-v1';   // the chunk cache of public/sw.js
const WORKER_OFF_MS = 30 * 60_000;
const since = (key: string) => { try { return Date.now() - (Number(sessionStorage.getItem(key)) || 0); } catch { return Infinity; } };
const mark = (key: string) => { try { sessionStorage.setItem(key, String(Date.now())); return true; } catch { return false; } };
const wait = (ms: number) => new Promise<void>(res => setTimeout(res, ms));
const reloadNow = () => { window.location.reload(); return new Promise<never>(() => {}); };

/** True for half an hour after the loader reloaded the page without its service worker. */
export const workerSwitchedOff = () => since(WORKER_OFF) < WORKER_OFF_MS;

/** The site, asked straight from the page. The service worker leaves every
 *  request that is not a GET alone, so this HEAD shows whether the network or
 *  the worker is what failed. Any answer below 500 counts. */
async function siteAnswers(): Promise<boolean> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 5000);
  try { return (await fetch(`/index.html?probe=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: c.signal })).status < 500; }
  catch { return false; }
  finally { clearTimeout(t); }
}

/** Unregister the service worker and drop its chunk cache. Never waited on for more than a few seconds. */
async function switchWorkerOff(): Promise<void> {
  const work = (async () => {
    try { await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister())); } catch { /* nothing registered */ }
    try { await caches.delete(ASSET_CACHE); } catch { /* no cache storage */ }
  })();
  await Promise.race([work, wait(4000)]);
}

// `Fallback` replaces the generic screen (Playbook's offers a way back to DailyWork).
export const retryImport = (fn: () => Promise<any>, Fallback: ComponentType = ChunkErrorScreen) => lazy(() =>
  fn().catch(async (err: unknown) => {
    if (!navigator.onLine) return { default: Fallback };
    // The browser's message names the chunk (Chrome) or just says the import
    // failed (Safari); either way Settings → Error Logs shows WHICH page
    // failed on WHICH build and what was done about it, instead of a silent
    // "couldn't open" on a phone. A first reload that works is not an error.
    const m = err instanceof Error ? err.message : String(err);
    if (!await siteAnswers()) {
      void logError(new Error(`chunk load failed (the site does not answer from this device, showing fallback): ${m}`), 'manual');
      return { default: Fallback };
    }
    if (since(RELOADED) > 30_000 && mark(RELOADED)) return reloadNow();
    if (navigator.serviceWorker?.controller && !workerSwitchedOff() && mark(WORKER_OFF)) {
      mark(RELOADED);
      await Promise.race([logError(new Error(`chunk load failed (a reload did not help though the site answers: reloading without the offline copy): ${m}`), 'manual'), wait(1500)]);
      await switchWorkerOff();
      return reloadNow();
    }
    void logError(new Error(`chunk load failed (already reloaded, showing fallback): ${m}`), 'manual');
    return { default: Fallback };
  })
);
