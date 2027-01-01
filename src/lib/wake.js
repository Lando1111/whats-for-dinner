// "Wake": the moments when what's on screen may be out of date. The app came back to the front,
// reception returned, or the sign-in was renewed. Screens refresh when it happens.
const FIRST_RETRY = 10000;
const LAST_RETRY = 5 * 60000;
const subs = new Set();
let soon = null;
let retry = null;
let wait = FIRST_RETRY;

export function onWake(fn) { subs.add(fn); return () => { subs.delete(fn); }; }

// Several of these often happen together, so they count as one.
export function wake() {
  clearTimeout(soon);
  soon = setTimeout(() => { clearTimeout(retry); retry = null; subs.forEach((fn) => fn()); }, 300);
}

// Something couldn't be loaded or sent: try again by itself, waiting longer each time.
export function retrySoon() {
  if (retry || typeof document === 'undefined') return;
  retry = setTimeout(() => {
    retry = null;
    if (navigator.onLine && document.visibilityState === 'visible') wake(); // otherwise the events below do it
  }, wait);
  wait = Math.min(wait * 2, LAST_RETRY);
}

export function watchForWake() {
  const fresh = () => { wait = FIRST_RETRY; wake(); };
  addEventListener('online', fresh);
  addEventListener('pageshow', (e) => { if (e.persisted) fresh(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fresh(); });
}
