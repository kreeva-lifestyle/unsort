// A promise that also ends the moment an AbortSignal fires (split out of faceId.ts, 30 Dec 2026).

/** The OS prompt's answer, or an AbortError the moment `signal` aborts (our deadline or a Cancel). The
 *  browser should reject on abort by itself, but a prompt that never came to the front (a Windows Security
 *  window behind the browser, owner 30 Dec 2026) could leave the promise pending, and the button read
 *  "Waiting for Face ID…" for good. The browser's own late answer is still caught, so nothing goes unhandled. */
export const untilAbort = <T>(p: Promise<T>, signal: AbortSignal): Promise<T> => new Promise<T>((resolve, reject) => {
  const stop = () => reject(Object.assign(new Error('The prompt was stopped'), { name: 'AbortError' }));
  if (signal.aborted) { p.catch(() => {}); stop(); return; }
  signal.addEventListener('abort', stop, { once: true });
  p.then(v => { signal.removeEventListener('abort', stop); resolve(v); }, e => { signal.removeEventListener('abort', stop); reject(e); });
});
