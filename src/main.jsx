import { render } from 'preact';
import { App } from './app.jsx';
import { applyTheme, getTheme } from './lib/theme.js';
import { applyMotion } from './lib/motion.js';
import { watchForWake } from './lib/wake.js';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { looksLikeRecipeText, sharedLink } from './lib/sharetext.js';

// Install updates as soon as they're published: check when the app opens, whenever it's brought
// back to the front, and hourly. A new version reloads the app once it's installed.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }
});

applyTheme(getTheme());
applyMotion();
watchForWake();

// Opened from Android's Share menu: ?url=…&text=… → a new recipe from the shared recipe text
// (selected on the page), or else from the link.
const q = new URLSearchParams(location.search);
if (q.has('url') || q.has('text')) {
  const all = `${q.get('text') || ''}\n${q.get('url') || ''}`;
  const shared = looksLikeRecipeText(all, q.get('title') || '') ? ['wfd-share-text', JSON.stringify({ text: all, title: q.get('title') || '' })] : sharedLink(all) ? ['wfd-share', sharedLink(all)] : null;
  if (shared) { try { sessionStorage.setItem(...shared); } catch { /* ignore */ } }
  history.replaceState(null, '', `${location.pathname}${shared ? '#/recipe/new' : location.hash}`);
}
render(<App />, document.getElementById('app'));
