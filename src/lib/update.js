// New versions install by themselves. The phone downloads one in the background, and it starts the next
// time the app is out of sight with nothing unfinished in it: no open pop-up, no typed text, no recipe
// being edited and nothing being saved.
import { useEffect } from 'preact/hooks';
import { layersOpen } from './back.js';
import { writing } from './supabase.js';

const holds = new Set();
// A screen with work that a restart would lose.
export function useHold(on = true) {
  useEffect(() => {
    if (!on) return;
    const hold = {};
    holds.add(hold);
    return () => { holds.delete(hold); };
  }, [on]);
}

const NOT_TEXT = ['checkbox', 'radio', 'file', 'button', 'submit', 'hidden'];
const typed = () => [...document.querySelectorAll('input, textarea')].some((el) => !NOT_TEXT.includes(el.type) && el.value.trim());
const canRestart = () => document.visibilityState === 'hidden' && !holds.size && !layersOpen() && !writing() && !typed();

export async function watchForUpdates() {
  const sw = navigator.serviceWorker;
  if (!sw || !import.meta.env.PROD) return;
  let hadOne = !!sw.controller;
  let replaced = false; // a new version has taken over, so this page is the old one
  let again = null;
  let reg = null;

  function tryUpdate() {
    clearTimeout(again);
    if (document.visibilityState !== 'hidden' || !(replaced || reg?.waiting)) return;
    if (!canRestart()) { again = setTimeout(tryUpdate, 3000); return; } // e.g. the last ticks are still being sent
    if (replaced) location.reload();
    else reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
  sw.addEventListener('controllerchange', () => {
    if (!hadOne) { hadOne = true; return; } // the very first install: nothing to replace
    // Restart once it has finished starting.
    const next = sw.controller;
    const ready = () => { if (next && next.state !== 'activated') return; replaced = true; tryUpdate(); };
    next?.addEventListener('statechange', ready);
    ready();
  });

  try { reg = await sw.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }); } catch { return; }
  const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); else tryUpdate(); });
  // Finished downloading while the app was already out of sight.
  reg.addEventListener('updatefound', () => { const next = reg.installing; next?.addEventListener('statechange', () => { if (next.state === 'installed') tryUpdate(); }); });
  setInterval(check, 60 * 60 * 1000);
}
