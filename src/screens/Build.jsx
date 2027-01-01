import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useRecipes, useMissingRecipes, isoDate, fromIso, EXTRAS_NAME } from '../lib/data.js';
import { loadPlan, loadExtras, savedWeek, weekDatesFrom } from '../lib/plan.js';
import { go, back } from '../lib/router.js';
import { onWake, retrySoon } from '../lib/wake.js';
import { weekName, weekRange, weeksFromNow } from '../lib/week.js';
import { ShopChecklist } from './ShopChecklist.jsx';
import { draftName } from '../lib/drafts.js';
import { Icon } from '../icons.jsx';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function Build({ start, household, say, userId }) {
  const recipes = useRecipes();
  const [plan, setPlan] = useState(null);
  const [extras, setExtras] = useState([]);
  const [trouble, setTrouble] = useState(null); // 'saved' = showing the copy on this phone, 'none' = nothing to show
  const dates = weekDatesFrom(start ? fromIso(start) : new Date());
  const today = isoDate(new Date());

  useEffect(() => {
    let live = true;
    const useSaved = () => {
      const saved = savedWeek(household.id, dates[0]);
      if (saved) { setPlan((cur) => cur || saved.plan); setExtras((cur) => (cur.length ? cur : saved.extras)); }
      setTrouble(saved ? 'saved' : 'none');
    };
    const load = async () => {
      try {
        const [p, x] = await Promise.all([loadPlan(household.id, dates[0], dates[6]), loadExtras(household.id, dates[0])]);
        if (!live) return;
        setPlan(p); setExtras(x); setTrouble(null);
      } catch {
        if (!live) return;
        useSaved();
        retrySoon();
      }
    };
    const slow = setTimeout(useSaved, 5000); // weak signal: don't keep them waiting
    load().then(() => clearTimeout(slow));
    const stop = onWake(load);
    return () => { live = false; clearTimeout(slow); stop(); };
  }, [dates[0], household.id]);

  const cookNights = (plan || []).filter((p) => p.kind === 'cook' && p.date >= today && p.recipe_id);
  const sources = useMemo(() => [
    ...cookNights.map((n) => ({ recipe_id: n.recipe_id, multiplier: n.multiplier })),
    ...extras.map((x) => ({ recipe_id: x.recipe_id, multiplier: x.multiplier }))
  ], [plan, extras]);
  const checking = useMissingRecipes(sources.map((x) => x.recipe_id));
  const missing = recipes ? new Set(sources.map((x) => x.recipe_id).filter((id) => !recipes.some((r) => r.id === id))).size : 0;
  const open = useRef(false); // once the list is up, keep it up, so a refresh can't clear the ticks
  if (plan && recipes && !checking) open.current = true;
  const title = (id) => recipes?.find((r) => r.id === id)?.title;

  return (
    <main class="main no-tabs">
      <header class="row-head" style="gap:4px">
        <button class="icon-btn" aria-label="Back" style="margin-left:-10px" onClick={() => back('week')}><Icon name="back" /></button>
        <div style="display:flex;flex-direction:column">
          <h1 class="title">Build shopping list</h1>
          <span style="line-height:22px">{start ? `${weekName(weeksFromNow(fromIso(start)))} · ` : ''}{weekRange(dates[0], dates[6])}</span>
        </div>
      </header>
      <p style="margin:0;font-size:15px;line-height:22px">Tick what you're <strong>missing</strong>. Everything else you've already got.</p>
      {plan && (
        <p class="cap" style="margin:0">
          Dinners: {cookNights.map((n) => `${DAY[fromIso(n.date).getDay()]}${n.multiplier === 2 ? ' ×2' : ''}`).join(', ') || 'none planned yet'}.
          {extras.length ? ` ${EXTRAS_NAME}: ${extras.map((x) => `${title(x.recipe_id) || 'recipe'}${x.multiplier === 2 ? ' ×2' : ''}`).join(', ')}.` : ''} Leftovers and nights out need nothing.
        </p>
      )}
      {trouble === 'saved' && <p class="cap" style="margin:0;padding:8px 12px;border-radius:12px;background:var(--duck);color:var(--ink)">Can't connect right now. This is the week as last seen on this phone.</p>}
      {missing > 0 && !checking && <p role="alert" style="margin:0;padding:8px 12px;border-radius:12px;background:var(--butter)">{missing === 1 ? "One recipe hasn't loaded, so its ingredients aren't here" : `${missing} recipes haven't loaded, so their ingredients aren't here`}. Try again when you have reception.</p>}
      {trouble === 'none' && !plan ? <p style="margin:0">Can't load this week right now. It will try again when you have reception.</p> : !open.current ? <p class="cap">Loading…</p> : sources.length === 0 ? (
        <div class="empty"><p style="margin:0;font-weight:700">Nothing to build from</p><p class="cap" style="margin:0">Plan some dinners or bake &amp; prep for this week first.</p><a class="btn" href="#/week">Back to the week</a></div>
      ) : (
        <ShopChecklist sources={sources} household={household} userId={userId} say={say} draft={draftName(userId, household.id, `build:${dates[0]}`)} onDone={() => go('shopping')} />
      )}
    </main>
  );
}
