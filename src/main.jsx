import { render } from 'preact';
import { App } from './app.jsx';
import { applyTheme, getTheme } from './lib/theme.js';
import { applyMotion } from './lib/motion.js';
import { watchForWake } from './lib/wake.js';
import './styles.css';
import { watchBack } from './lib/back.js';
import { watchForUpdates } from './lib/update.js';
import { looksLikeRecipeText, sharedLink } from './lib/sharetext.js';

applyTheme(getTheme());
applyMotion();
watchForWake();
watchForUpdates();

// Opened from Android's Share menu: ?url=…&text=… → a new recipe from the shared recipe text
// (selected on the page), or else from the link.
const q = new URLSearchParams(location.search);
if (q.has('url') || q.has('text')) {
  const all = `${q.get('text') || ''}\n${q.get('url') || ''}`;
  const shared = looksLikeRecipeText(all, q.get('title') || '') ? ['wfd-share-text', JSON.stringify({ text: all, title: q.get('title') || '' })] : sharedLink(all) ? ['wfd-share', sharedLink(all)] : null;
  if (shared) { try { sessionStorage.setItem(...shared); } catch { /* ignore */ } }
  history.replaceState(null, '', `${location.pathname}${shared ? '#/recipe/new' : location.hash}`);
}
watchBack();
render(<App />, document.getElementById('app'));
