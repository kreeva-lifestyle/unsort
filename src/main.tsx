import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './App'
import { installGlobalErrorHandlers } from './lib/errorLogger'
import { runLaunch } from './lib/launch'
import { workerSwitchedOff } from './lib/retryImport'

declare const __BUILD_ID__: string   // injected by vite define: the same id as in sw.js

// Read before auth-js clears it: a password-recovery link's hash is gone
// the moment the token has been read, but the reset form stays on screen.
const openedFromAuthLink = /type=recovery|error_code=/.test(window.location.hash)

installGlobalErrorHandlers()
// The splash index.html painted becomes the branded launch: one sheen on
// the crest, then it flies into the header once the app is up.
runLaunch()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

if ('serviceWorker' in navigator) {
  // No controller now means this page did not come through a service worker,
  // so the first one to take it over is not an update (see SW_UPDATED below).
  const hadWorker = !!navigator.serviceWorker.controller;
  window.addEventListener('load', () => {
    // The loader reloaded this page WITHOUT the worker because the worker's
    // copy of the app failed while the site itself answered (retryImport).
    // It stays off for that half hour and registers again on a later load.
    if (workerSwitchedOff()) return;
    navigator.serviceWorker.register('/sw.js').then(reg => {
      // reg.update() can reject transiently (network blip, or sw.js 404 mid-
      // deploy) — swallow it so these harmless update-check failures don't
      // surface as unhandled rejections in the error log. The existing worker
      // keeps running; the next tick retries.
      if (reg) setInterval(() => { reg.update().catch(() => {}); }, 60_000);
    }).catch(e => console.error('SW registration failed:', e));
  });
  // Only logged-in users should see the "Update Available" prompt — showing it
  // over the login/loading screen is confusing and looks like a stuck load.
  // Not-logged-in: the new SW already controls the page (skipWaiting+claim), so
  // fresh assets load on the next navigation — no overlay needed. The same
  // goes for the Face ID lock screen (a kept session, but the user is not
  // in) and the password-reset form (a reload re-parses a used link).
  const isLoggedIn = () => {
    try {
      if (localStorage.getItem('doAppLocked') === '1') return false;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const v = localStorage.getItem(k);
          if (v && v !== 'null' && JSON.parse(v)?.access_token) return true;
        }
      }
    } catch { /* private mode / parse error */ }
    return false;
  };
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'SW_UPDATED') {
      // The page already runs that build or a newer one (opened after the deploy, straight from the site, or the
      // CDN handed back an older sw.js): nothing to update. Both ids are the build time in ms (vite.config.ts).
      // Workers from before 30 Dec 2026 send no id and count as an update, as before.
      if (e.data.build && Number(e.data.build) <= Number(__BUILD_ID__)) return;
      // A worker installing on a page that loaded without one (a first visit,
      // or after the loader switched it off) is not an update: the page
      // already has the newest files, straight from the site.
      if (!hadWorker && performance.now() < 60_000) return;
      if (/^#\/(s|rc)\//.test(window.location.hash) || openedFromAuthLink) return;
      if (!isLoggedIn() || document.querySelector('.login-page')) return;   // sign-in or Face ID lock screen
      if (document.getElementById('sw-update-overlay')) return;   // two deploys back to back: one prompt
      const overlay = document.createElement('div');
      overlay.id = 'sw-update-overlay';
      overlay.setAttribute('style', 'position:fixed;inset:0;z-index:99999;background:rgba(6,8,16,.85);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,-apple-system,sans-serif');
      overlay.innerHTML = `
        <div style="background:rgba(15,20,32,.95);border:1px solid oklch(0.55 0.22 265 / .2);border-radius:14px;padding:32px 28px;text-align:center;max-width:340px;width:100%">
          <div style="width:48px;height:48px;margin:0 auto 16px;border-radius:12px;background:oklch(0.55 0.22 265 / .12);display:flex;align-items:center;justify-content:center">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#818CF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>
          </div>
          <div style="font-family:Sora,Inter,sans-serif;font-size:16px;font-weight:700;color:#E2E8F0;margin-bottom:8px">Update Available</div>
          <div style="font-size:13px;color:#8896B0;line-height:1.5;margin-bottom:24px">A new version of DailyOffice is ready. Please update to continue.</div>
          <button style="width:100%;padding:12px 20px;border-radius:8px;border:none;background:linear-gradient(135deg,oklch(0.55 0.22 265),oklch(0.65 0.18 270));color:#fff;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;min-height:44px">Update Now</button>
        </div>`;
      overlay.querySelector('button')!.onclick = () => window.location.reload();
      document.body.appendChild(overlay);
    }
  });
}

// Enable :active CSS on iOS Safari (requires touchstart listener on body)
document.addEventListener('touchstart', () => {}, { passive: true });

// Haptic feedback on button taps (native feel)
document.addEventListener('touchstart', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('button, [role="button"]')) {
    try { navigator.vibrate?.(8); } catch {}
  }
}, { passive: true });
