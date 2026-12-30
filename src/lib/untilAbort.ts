// A promise that also ends the moment an AbortSignal fires (split out of faceId.ts, 30 Dec 2026).

/** The OS prompt's answer, or an AbortError the moment `signal` aborts (our deadline or a Cancel). The
 *  browser should reject on abort by itself, but a prompt that never came to the front (a Windows Security
 *  window behind the browser, owner 30 Dec 2026) could leave the promise pending, and the button read
 *  "Waiting for Face ID…" for good. The browser's own late answer is still caught, so nothing goes unhandled,
 *  and reported to `onLate` (its error name, or 'answered') with how long after our stop it came. */
export const untilAbort = <T>(p: Promise<T>, signal: AbortSignal, onLate?: (outcome: string, msAfter: number) => void): Promise<T> => new Promise<T>((resolve, reject) => {
  let stoppedAt = 0;
  const stop = () => { stoppedAt = Date.now(); reject(Object.assign(new Error('The prompt was stopped'), { name: 'AbortError' })); };
  const late = (outcome: string) => { if (stoppedAt) onLate?.(outcome, Date.now() - stoppedAt); };
  const nameOf = (e: unknown) => (e as { name?: string })?.name || 'Error';
  if (signal.aborted) { stop(); p.then(() => late('answered'), e => late(nameOf(e))); return; }
  signal.addEventListener('abort', stop, { once: true });
  p.then(v => { signal.removeEventListener('abort', stop); late('answered'); resolve(v); },
    e => { signal.removeEventListener('abort', stop); late(nameOf(e)); reject(e); });
});
