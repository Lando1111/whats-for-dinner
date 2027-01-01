import { useCallback, useEffect, useState } from 'preact/hooks';
import { eggsOn } from './lib/eggs.js';
import { secret } from './lib/trophies.js';
import { Peekaboo } from './Eggs.jsx';
import { supabase, friendly, savedSession, renewNow } from './lib/supabase.js';
import { useRoute, go } from './lib/router.js';
import { Icon } from './icons.jsx';
import { SignIn } from './screens/SignIn.jsx';
import { Onboarding } from './screens/Onboarding.jsx';
import { Week } from './screens/Week.jsx';
import { Recipes } from './screens/Recipes.jsx';
import { Recipe } from './screens/Recipe.jsx';
import { RecipeEdit } from './screens/RecipeEdit.jsx';
import { Shopping } from './screens/Shopping.jsx';
import { Build } from './screens/Build.jsx';
import { openRecipes, closeRecipes, refreshRecipes } from './lib/data.js';
import { flush } from './lib/shopping.js';
import { onWake, wake, retrySoon } from './lib/wake.js';
import { forget, COPIES } from './lib/saved.js';
import { Settings } from './screens/Settings.jsx';
import { Household } from './screens/Household.jsx';
import { loadMemberships, savedMemberships, joinHousehold } from './lib/households.js';

const INVITE_KEY = 'wfd-invite';
const readInvite = () => { try { return localStorage.getItem(INVITE_KEY); } catch { return null; } };
const clearInvite = () => { try { localStorage.removeItem(INVITE_KEY); } catch { /* ignore */ } };

const TABS = [
  { name: 'week', label: 'Week', icon: 'week' },
  { name: 'shopping', label: 'Shopping', icon: 'cart' },
  { name: 'recipes', label: 'Recipes', icon: 'book' },
  { name: 'settings', label: 'Settings', icon: 'gear' }
];

export function App() {
  const route = useRoute();
  const [session, setSession] = useState(() => savedSession() || undefined);
  const [{ list: memberships, open: member }, setHome] = useState({ list: [], open: undefined }); // open: undefined = loading, null = not in a household
  const [stuck, setStuck] = useState(false); // couldn't load the household, and there's no saved copy
  const [toast, setToast] = useState(null);
  const [peek] = useState(() => eggsOn() && Math.random() < 1 / 40); // now and then the pizza peeks out
  const [peekReady, setPeekReady] = useState(false);

  const say = useCallback((text, err = false) => {
    // At the top while a pop-up or Undo is showing, so it covers neither.
    setToast({ text, err, top: !!document.querySelector('.scrim, .toast.undo') });
    setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), 4500);
  }, []);

  // Remember an invite link so it survives signing in.
  useEffect(() => {
    if (route.name === 'join' && route.param) {
      try { localStorage.setItem(INVITE_KEY, route.param); } catch { /* ignore */ }
    }
  }, [route.name, route.param]);

  useEffect(() => {
    // Without reception an old sign-in can't be renewed, and Supabase then reports no session. That isn't
    // a sign-out: keep using the one saved on the phone. Only a real sign-out removes it.
    const settle = (s) => setSession(s || savedSession());
    supabase.auth.getSession().then(({ data }) => settle(data.session), () => settle(null));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      settle(s);
      if (event === 'TOKEN_REFRESHED') wake();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;
  const loadMember = useCallback(async () => {
    if (!userId) { closeRecipes(); setHome({ list: [], open: undefined }); return; }
    const show = (next) => {
      if (next.open) openRecipes(next.open.household_id); else closeRecipes();
      setHome((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    const saved = savedMemberships(userId);
    if (saved?.open) show(saved);
    try {
      show(await loadMemberships(userId));
      setStuck(false);
    } catch { if (!saved?.open) setStuck(true); retrySoon(); }
  }, [userId]);

  useEffect(() => { loadMember(); }, [loadMember]);

  // Back at the front, or back in reception: send what's waiting and get the latest.
  useEffect(() => {
    if (!userId) return;
    flush();
    return onWake(() => {
      if (navigator.onLine) renewNow();
      flush();
      loadMember();
      refreshRecipes().catch(() => {});
    });
  }, [userId, loadMember]);

  let screen;
  if (session === undefined || (session && member === undefined)) {
    screen = <div class="main no-tabs">{stuck ? (
      <div style="margin:auto;display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center">
        <p style="margin:0">Can't connect, and there's no saved copy on this phone yet.</p>
        <button class="btn" onClick={() => { setStuck(false); renewNow(); loadMember(); }}>Try again</button>
      </div>
    ) : <p class="cap" style="margin:auto">Loading…</p>}</div>;
  } else if (!session) {
    screen = <SignIn say={say} invited={!!readInvite()} />;
  } else if (member === null) {
    screen = <Onboarding say={say} invite={readInvite()} onDone={() => { clearInvite(); loadMember(); go('week'); }} onDropInvite={() => { clearInvite(); loadMember(); }} />;
  } else {
    const props = { key: member.household_id, member, household: member.households, reload: loadMember, say, userId, memberships };
    const canEdit = member.role !== 'shopping';
    const name = route.name === 'join' ? 'week' : route.name;
    if (route.name === 'join') { clearInvite(); }
    if (route.name === 'join' && route.param) screen = <JoinAnother token={route.param} member={member} say={say} />;
    else if (name === 'settings') screen = <Settings {...props} />;
    else if (name === 'household') screen = <Household {...props} />;
    else if (name === 'shopping') screen = <Shopping {...props} />;
    else if (name === 'build' && canEdit) screen = <Build {...props} start={route.param} />;
    else if (name === 'recipes') screen = <Recipes canEdit={canEdit} />;
    else if (name === 'recipe' && (route.param === 'new' || route.sub === 'edit') && canEdit) screen = <RecipeEdit {...props} id={route.param} />;
    else if (name === 'recipe' && route.param) screen = <Recipe {...props} key={`${member.household_id}|${route.param}|${route.sub}`} id={route.param} startDoubled={route.sub === 'x2'} canEdit={canEdit} />;
    else screen = <Week {...props} />;
  }

  const showTabs = session && member && !['recipe', 'build'].includes(route.name);
  useEffect(() => { if (peek && showTabs && !peekReady) { const t = setTimeout(() => setPeekReady(true), 1500); return () => clearTimeout(t); } }, [peek, showTabs]);
  const current = route.name === 'household' ? 'settings' : route.name;
  useEffect(() => { if (session === null) forget(...Object.values(COPIES)); }, [session]); // signed out: changes not yet sent are kept
  return (
    <div class="app">
      {screen}
      {showTabs && (
        <div class="tabs">
          <nav aria-label="Main">
            {TABS.map((t) => (
              <a href={`#/${t.name}`} aria-current={current === t.name || (t.name === 'week' && !TABS.some((x) => x.name === current)) ? 'page' : undefined}>
                <span><Icon name={t.icon} /></span>{t.label}
              </a>
            ))}
          </nav>
        </div>
      )}
      {peekReady && showTabs && <Peekaboo onCatch={() => { say('Caught me!'); secret('peekaboo', say); }} />}
      {toast && <div class={`toast msg${toast.err ? ' err' : ''}${toast.top ? ' top' : ''}`} role="status">{toast.text}</div>}
    </div>
  );
}

// Someone already in a household opened an invite link: join that one too (their own stays).
function JoinAnother({ token, member, say }) {
  const [busy, setBusy] = useState(false);
  async function join() {
    setBusy(true);
    try { await joinHousehold(token, member.display_name); } catch (err) { say(friendly(err), true); setBusy(false); }
  }
  return (
    <main class="main">
      <div style="text-align:center;display:flex;flex-direction:column;gap:8px;margin-top:24px">
        <h1 class="display">Join another household?</h1>
        <p class="cap" style="margin:0">You've been invited to another household. You'll keep {member.households.name} and can switch between them in Settings.</p>
      </div>
      <button class="btn" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join household'}</button>
      <button class="btn outline" onClick={() => go('week')}>Not now</button>
    </main>
  );
}
