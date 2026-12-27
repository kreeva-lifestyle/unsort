// What a press feels like (owner, 27 Dec 2026, DailyWork only): a light tap on
// every button ("For all buttons can be add haptic?"), and a different one —
// three quick pulses — when something goes wrong ("On error a different kind
// of haptic"). Android phones: the Vibration API. iPhone: Safari has no
// Vibration API, but from iOS 18 a tap on a checkbox drawn as the system
// switch (<input type="checkbox" switch>) plays the light tick — so a hidden
// one is tapped through its label (three times, spaced, for an error). Older
// iPhones and computers feel nothing.
const IOS = typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

let busy = false;
let lastTap = 0;
let lastError = 0;

/** One iPhone tick: a hidden system switch, clicked through its label and taken away again. */
function switchTick(): void {
  busy = true; // the hidden switch's own clicks come back through the page's listener
  try {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // A feel is a nicety: a browser that refuses it must never break the press it rides on. Nothing to report.
  } finally {
    busy = false;
  }
}

/** One light tap. Two calls within 80 ms (a label and its checkbox) give one tap. */
export function tapFeel(): void {
  const now = Date.now();
  if (busy || now - lastTap < 80) return;
  lastTap = now;
  if (IOS) { switchTick(); return; }
  try { if (typeof navigator.vibrate === 'function') navigator.vibrate(15); } catch { /* see switchTick */ }
}

/** The error feel: three quick pulses. A toast and a red box for one failure (within 700 ms) give one. */
export function errorFeel(): void {
  const now = Date.now();
  if (busy || now - lastError < 700) return;
  lastError = now;
  if (IOS) { switchTick(); window.setTimeout(switchTick, 110); window.setTimeout(switchTick, 220); return; }
  try { if (typeof navigator.vibrate === 'function') navigator.vibrate([30, 60, 30, 60, 30]); } catch { /* see switchTick */ }
}
