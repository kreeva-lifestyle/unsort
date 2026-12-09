// Self-contained error tracking — writes unhandled errors to Supabase.
// Scope: unexpected/unhandled errors (render crashes, window.onerror,
// unhandledrejection) plus best-effort background writes via logSwallowed.
// Handled errors that go through addToast(friendlyError) are deliberately
// NOT logged — they're expected and already surfaced.
import { supabase } from './supabase';
import { noteError } from './recentErrors';

type ErrorSource = 'boundary' | 'window' | 'promise' | 'manual';

// Rate limiting — a render loop could otherwise flood the table.
const recentSignatures = new Map<string, number>();
const DEDUPE_WINDOW_MS = 60_000;
const SESSION_CAP = 50;
let sessionCount = 0;

// Browser noise that isn't actionable: cross-origin script errors, benign
// ResizeObserver warnings, extension-injected failures, and the QZ Tray
// print-bridge WebSocket closing in the background (print station quit / PC
// slept) — a real print attempt already surfaces "QZ Tray is not running".
const NOISE = [
  'ResizeObserver loop',
  'Script error.',
  'Non-Error promise rejection captured',
  'Connection closed before response received',
  // qz-tray's port probe: while it tries 8181 → 8282 → … a socket from an
  // earlier attempt can open after a later one failed and nulled the shared
  // connection object (qz-tray.js findConnection/onopen). The connect()
  // promise still settles through deeper()/reject, so nothing is lost — it
  // is the Print Station's 15 s retry on a PC where QZ Tray is closed.
  "Cannot read properties of null (reading 'established')",
];

// A dropped connection is the visitor's network, not an app error: every
// screen already shows "Network error — check your connection" through
// friendlyError. The global handler only sees the ones a browser raised as
// an unhandled rejection (Firefox: "NetworkError when attempting to fetch
// resource.", Chrome: "Failed to fetch", Safari: "Load failed").
const NETWORK_DROP = ['NetworkError when attempting to fetch resource', 'Failed to fetch', 'Load failed'];

function isNoise(message: string, source?: ErrorSource): boolean {
  if (NOISE.some(n => message.includes(n))) return true;
  return source === 'promise' && NETWORK_DROP.some(n => message.includes(n));
}

// A link opened inside another app (a wallet, a reader mode, a chat app's
// built-in browser) gets that app's own scripts run in the page, and a
// browser extension does the same. When one of those throws, the stack names
// the page itself or the extension, never a file of this app (error log
// 5 Oct: window.ethereum / __firefox__ on a public share link). Only the two
// global handlers are filtered, and only when the stack names files and none
// is ours; an error with no file in its stack is kept.
const OWN_CODE = /\/assets\/|\/src\/|\/node_modules\//;
function isInjected(stack: string | null, source: ErrorSource): boolean {
  if (!stack || (source !== 'window' && source !== 'promise')) return false;
  const files = stack.split('\n').filter(line => /[a-z-]+:\/\//i.test(line));
  return files.length > 0 && !files.some(line => OWN_CODE.test(line));
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message || err.name || 'Unknown error';
  if (typeof err === 'string') return err;
  try { return JSON.stringify(err); } catch { return String(err); }
}

function stackOf(err: unknown): string | null {
  if (err instanceof Error && err.stack) return err.stack;
  return null;
}

// Best-effort background writes (audit trail, print-log housekeeping,
// heartbeats) used to end in console.warn, which nobody reads on a phone.
// They now land in Settings → Error Logs with a context prefix.
export function logSwallowed(context: string, err: unknown): void {
  void logError(new Error(`${context}: ${messageOf(err)}`), 'manual');
}

export async function logError(err: unknown, source: ErrorSource, extra?: { componentStack?: string }) {
  try {
    const message = messageOf(err).slice(0, 2000);
    if (!message || isNoise(message, source) || isInjected(stackOf(err), source)) return;
    noteError(message);
    if (sessionCount >= SESSION_CAP) return;

    const signature = `${source}::${message}`;
    const now = Date.now();
    const last = recentSignatures.get(signature);
    if (last && now - last < DEDUPE_WINDOW_MS) return;
    recentSignatures.set(signature, now);
    sessionCount++;

    let stack = stackOf(err);
    if (extra?.componentStack) stack = `${stack || ''}\n--- Component stack ---${extra.componentStack}`;

    // Read user from local session (no network round-trip).
    let userId: string | null = null;
    let userEmail: string | null = null;
    try {
      const { data } = await supabase.auth.getSession();
      userId = data.session?.user?.id ?? null;
      userEmail = data.session?.user?.email ?? null;
    } catch { /* session unavailable — log anonymously */ }

    await supabase.from('error_logs').insert({
      message,
      stack: stack ? stack.slice(0, 8000) : null,
      source,
      url: typeof window !== 'undefined' ? window.location.href : null,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
      user_id: userId,
      user_email: userEmail,
    });
  } catch {
    // Logging must never throw or cascade — swallow silently.
  }
}

let installed = false;
export function installGlobalErrorHandlers() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    logError(event.error ?? event.message, 'window');
  });

  window.addEventListener('unhandledrejection', (event) => {
    logError(event.reason ?? 'Unhandled promise rejection', 'promise');
  });
}
