import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { supabase, friendly } from '../lib/supabase.js';
import { useRecipes, useMissingRecipes, usePhotoUrls, isoDate, fromIso, EXTRAS_NAME } from '../lib/data.js';
import { loadPlan, addNight, leftoversBlocked, planRecipe, clearNight, updateNight, upsertNight, setLeftoverNights, pickRecipe, planFill, weekDatesFrom, savedWeek, saveWeek, loadExtras, addExtra, updateExtra, removeExtra, moveNight } from '../lib/plan.js';
import { onWake, retrySoon } from '../lib/wake.js';
import { checkMove, dayName } from '../lib/movenight.js';
import { Recipes } from './Recipes.jsx';
import { useBack } from '../lib/back.js';
import { weekName, weekRange, rememberWeek, rememberedOffset } from '../lib/week.js';
import { Icon } from '../icons.jsx';
import { HouseholdSwitch, HouseholdChip } from './HouseholdSwitch.jsx';
import { confetti, buzz, motionOn } from '../lib/motion.js';
import { TROPHIES, eggsOn, headerTitle, pizzaHat, isUfoHour, specialDay, shroveTuesday, isEasterWeekend, easterEggDates, anniversary, lastYearIso, DEFAULT_TITLE } from '../lib/eggs.js';
import { checkTrophies, secret } from '../lib/trophies.js';
import { useNow, PizzaMark, Ufo, Snow, EasterEgg } from '../Eggs.jsx';

const EGG_COLOURS = ['#f2b08a', '#b9d3a6', '#aed0d4', '#f4d77f'];
const readList = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const writeList = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

const TROPHY_NAME = Object.fromEntries(TROPHIES.map((t) => [t.id, t.name]));
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekStart(offsetWeeks = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offsetWeeks * 7);
  return d;
}

const dayLabel = (iso) => { const d = fromIso(iso); return `${DAY[d.getDay()]} ${d.getDate()}`; };

// A doubled night opens its recipe doubled.
const recipeLink = (id, planned) => `#/recipe/${id}${planned?.multiplier === 2 ? '/x2' : ''}`;

export function Week({ household, member, say, memberships, userId }) {
  const [switching, setSwitching] = useState(false);
  const canEdit = member.role !== 'shopping';
  const recipes = useRecipes();
  const [offset, setWeek] = useState(rememberedOffset);
  const setOffset = (n) => { setWeek(n); rememberWeek(weekStart(n)); };
  const [plan, setPlan] = useState([]);
  const [ahead, setAhead] = useState([]); // the six nights after this week, for choosing leftovers nights
  const [loaded, setLoaded] = useState(null); // Monday of the week `plan` holds
  const [copied, setCopied] = useState(null); // Monday of the saved copy on screen, until the latest arrives
  const [failed, setFailed] = useState(false);
  const loadNo = useRef(0);
  const [recent, setRecent] = useState([]);
  const [open, setOpen] = useState(null); // date iso
  const [busy, setBusy] = useState(false);
  const [extras, setExtras] = useState([]);
  const [pickingExtra, setPickingExtra] = useState(false);
  useBack(() => setPickingExtra(false), pickingExtra);
  const [fresh, setFresh] = useState({}); // date → order, for nights Fill the week just planned
  const now = useNow();
  const eggs = eggsOn();
  const [history, setHistory] = useState(null); // every planned night, for trophies and the anniversary card
  const [annivHidden, setAnnivHidden] = useState(false);
  const [eggsFound, setEggsFound] = useState(() => readList(`wfd-easter-${now.getFullYear()}`));

  const start = weekStart(offset);
  const dates = weekDatesFrom(start);
  const todayIso = isoDate(new Date());
  const repeatWeeks = household.settings?.no_repeat_weeks ?? 2;

  // The week on screen, the weeks before it (no repeats) and the six nights after it (leftovers).
  const fetchWeek = async () => {
    const from = new Date(start); from.setDate(from.getDate() - repeatWeeks * 7);
    const to = fromIso(dates[6]); to.setDate(to.getDate() + 6);
    const rows = await loadPlan(household.id, isoDate(from), isoDate(to));
    return {
      plan: rows.filter((r) => r.date >= dates[0] && r.date <= dates[6]),
      ahead: rows.filter((r) => r.date > dates[6]),
      recent: rows.filter((r) => r.date < dates[0] && r.recipe_id).map((r) => r.recipe_id)
    };
  };
  const load = useCallback(async () => {
    const no = ++loadNo.current;
    try {
      const [week, ex] = await Promise.all([fetchWeek(), loadExtras(household.id, dates[0])]);
      if (no !== loadNo.current) return; // a later load (or another week) has taken over
      setPlan(week.plan); setAhead(week.ahead); setRecent(week.recent); setExtras(ex);
      setLoaded(dates[0]); setFailed(false);
      saveWeek(household.id, dates[0], week.plan, ex);
    } catch { if (no === loadNo.current) { setFailed(true); retrySoon(); } }
  }, [dates[0], repeatWeeks, household.id]);
  // Until this week has loaded, its nights aren't known to be empty: show that, and don't let anything be planned.
  const ready = loaded === dates[0];

  const shown = ready || copied === dates[0];

  useEffect(() => {
    setFailed(false);
    const saved = savedWeek(household.id, dates[0]);
    if (saved && !ready) { setPlan(saved.plan); setExtras(saved.extras); setAhead([]); setRecent([]); setLoaded(null); setCopied(dates[0]); }
    // On a weak signal the answer can take a while: say what's on screen meanwhile.
    const slow = setTimeout(() => { if (saved && !ready) setFailed(true); }, 5000);
    load().then(() => clearTimeout(slow));
    const stop = onWake(load);
    return () => { clearTimeout(slow); stop(); };
  }, [load]);

  // Live updates from the other phone.
  useEffect(() => {
    const ch = supabase.channel(`plan-${household.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_plan', filter: `household_id=eq.${household.id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'week_extras', filter: `household_id=eq.${household.id}` }, () => load())
      .subscribe((status) => { if (status === 'SUBSCRIBED') load(); }); // also after a reconnect: anything missed meanwhile
    return () => { supabase.removeChannel(ch); };
  }, [household.id, load]);

  const byDate = useMemo(() => Object.fromEntries(plan.map((p) => [p.date, p])), [plan]);

  // Move a meal to another night: press and hold its tile, then drag onto another night.
  // Dropping on a planned night swaps the two. A tap still opens the night as usual.
  const [moving, setMoving] = useState(null); // { from, over, x, y }
  const press = useRef(null);
  const skipClick = useRef(false);
  async function moveTo(from, to) {
    const check = checkMove(plan, from, to, todayIso);
    if (!check.ok) { if (check.why) say(check.why, true); return false; }
    try {
      await moveNight(byDate[from], to);
      await load();
      buzz(12);
      say(check.swap ? `Swapped ${dayName(from)} and ${dayName(to)}` : `Moved to ${dayName(to)}`);
      return true;
    } catch (e) { say(friendly(e), true); return false; }
  }
  function pressStart(e, iso) {
    if (!canEdit || !ready || !byDate[iso] || iso < todayIso || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const p = { from: iso, x: e.clientX, y: e.clientY, active: false };
    const noScroll = (ev) => { if (p.active) ev.preventDefault(); };
    const onMove = (ev) => {
      if (!p.active) { if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 10) finish(false); return; }
      if (ev.clientY > innerHeight - 150) scrollBy(0, 12); else if (ev.clientY < 80) scrollBy(0, -12);
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-night]')?.dataset.night || null;
      p.over = over;
      setMoving({ from: iso, over, x: ev.clientX, y: ev.clientY });
    };
    const onUp = (ev) => finish(ev.type === 'pointerup');
    function finish(drop) {
      clearTimeout(p.timer);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
      removeEventListener('touchmove', noScroll);
      press.current = null;
      if (!p.active) return;
      setMoving(null);
      if (drop && p.over && p.over !== p.from) moveTo(p.from, p.over);
      skipClick.current = true; setTimeout(() => { skipClick.current = false; }, 400);
    }
    p.timer = setTimeout(() => { p.active = true; setMoving({ from: iso, over: iso, x: p.x, y: p.y }); buzz(15); }, 380);
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
    addEventListener('touchmove', noScroll, { passive: false });
    press.current = p;
  }
  const dropState = (iso) => {
    if (!moving || moving.over !== iso || iso === moving.from) return '';
    return checkMove(plan, moving.from, iso, todayIso).ok ? ' drop-ok' : ' drop-no';
  };
  const rById = useMemo(() => Object.fromEntries((recipes || []).map((r) => [r.id, r])), [recipes]);
  const checking = useMissingRecipes([...plan, ...extras].map((p) => p.recipe_id));
  const noRecipe = (id) => (!recipes || checking ? 'Loading…' : id ? "Recipe hasn't loaded" : 'Recipe removed');
  const urls = usePhotoUrls([...plan, ...extras].map((p) => rById[p.recipe_id]?.photo_path));
  // Trophies: worked out from the plan when the Week screen opens and after Fill the week.
  const trophies = useCallback(async () => {
    try {
      const { plan: all, fresh: news } = await checkTrophies(household, recipes);
      setHistory(all);
      if (news.length && eggsOn()) {
        const names = news.map((id) => TROPHY_NAME[id]).filter(Boolean);
        say(names.length === 1 ? `Trophy unlocked: ${names[0]}` : `${names.length} trophies unlocked: ${names.join(', ')}`);
      }
    } catch { /* offline: try next time */ }
  }, [household.id, recipes]);
  const checked = useRef(false);
  useEffect(() => { if (recipes && !checked.current) { checked.current = true; trophies(); } }, [recipes, trophies]);

  const ufo = eggs && isUfoHour(now);
  useEffect(() => { if (ufo && motionOn()) secret('night_owl', say); }, [ufo]);

  const years = anniversary(household.created_at, now);
  const annivKey = `wfd-anniv-${household.id}-${years}`;
  const showAnniv = years > 0 && history && !annivHidden && !readList(annivKey).length;
  const annivStats = useMemo(() => {
    if (!showAnniv) return null;
    const cooks = history.filter((p) => p.kind === 'cook' && p.recipe_id);
    const tally = {};
    for (const p of cooks) tally[p.recipe_id] = (tally[p.recipe_id] || 0) + 1;
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    return { dinners: cooks.length, top: top && rById[top[0]] ? { title: rById[top[0]].title, n: top[1] } : null };
  }, [showAnniv, history, rById]);

  const shrove = isoDate(shroveTuesday(start.getFullYear()));
  const hunt = eggs && offset === 0 && isEasterWeekend(now) ? easterEggDates(dates, now.getFullYear()) : [];
  function findEgg(iso) {
    const key = `wfd-easter-${now.getFullYear()}`;
    const next = [...new Set([...eggsFound, iso])];
    setEggsFound(next); writeList(key, next);
    buzz(12);
    if (hunt.every((d) => next.includes(d))) {
      confetti({ shape: 'egg' });
      say('You found all the eggs! Happy Easter.');
      secret('egg_hunt', say);
    }
  }

  const extraRun = async (fn) => { try { await fn(); await load(); } catch (e) { say(friendly(e), true); } };

  async function fill(e) {
    if (!recipes?.length) return say('Add some recipes first.', true);
    const box = e.currentTarget.getBoundingClientRect();
    setBusy(true);
    try {
      // Check the plan again first, and only ever add to empty nights.
      const now = await fetchWeek();
      const future = dates.filter((d) => d >= todayIso);
      const chosen = planFill({ recipes, weekDates: future, plan: now.plan, recent: now.recent, settings: household.settings });
      const picks = [];
      for (const pick of chosen) {
        const { date, recipe } = pick;
        if (await addNight(household.id, date, { kind: 'cook', recipe_id: recipe.id, multiplier: 1, makes_leftovers: !!recipe.makes_leftovers, note: null, leftovers_from_id: null })) picks.push(pick);
      }
      await load();
      if (picks.length) {
        setFresh(Object.fromEntries(picks.map((p, i) => [p.date, i])));
        setTimeout(() => setFresh({}), 1600);
        buzz(15);
        // Whole week planned: a small burst from the tile.
        if (now.plan.filter((p) => p.date >= todayIso).length + picks.length >= future.length) confetti({ x: box.left + box.width / 2, y: box.top + box.height / 2, count: 70, spread: 100, duration: 2000 });
        trophies();
      }
      say(picks.length ? `Filled ${picks.length} ${picks.length === 1 ? 'night' : 'nights'}. Tap any night to change it.` : 'No empty nights left to fill.');
    } catch (e) { say(friendly(e), true); load(); }
    setBusy(false);
  }

  const range = weekRange(dates[0], dates[6]);
  const label = weekName(offset);
  const emptyFuture = dates.filter((d) => d >= todayIso && !byDate[d]).length;

  return (
    <main class="main">
      <header class="row-head" style="position:relative">
        <PizzaMark hat={eggs ? pizzaHat(now) : null} />
        <h1 class="title">{eggs ? headerTitle(now) : DEFAULT_TITLE}</h1>
        {ufo && <Ufo />}
      </header>
      {eggs && specialDay(now) === 'christmas' && <Snow />}
      {showAnniv && (
        <div class="card pop" style="padding:14px 16px;background:var(--butter);display:flex;gap:12px;align-items:flex-start">
          <Icon name="trophy" size={28} />
          <div style="flex:1;display:flex;flex-direction:column;gap:2px">
            <strong style="font:600 18px/24px var(--display)">{years === 1 ? 'One year' : `${years} years`} of dinners!</strong>
            <span>{annivStats.dinners} dinners planned so far.{annivStats.top ? ` Most cooked: ${annivStats.top.title} (${annivStats.top.n === 1 ? 'once' : `${annivStats.top.n} times`}).` : ''}</span>
          </div>
          <button class="icon-btn" aria-label="Close" onClick={() => { writeList(annivKey, [1]); setAnnivHidden(true); }}><Icon name="close" size={18} /></button>
        </div>
      )}
      <HouseholdChip memberships={memberships} household={household} onOpen={() => setSwitching(true)} />
      {switching && <HouseholdSwitch memberships={memberships} current={household.id} userId={userId} onClose={() => setSwitching(false)} say={say} />}
      <div class="row-head" style="gap:4px">
        <button class="icon-btn" aria-label="Previous week" onClick={() => setOffset(offset - 1)}><Icon name="back" /></button>
        <div style="display:flex;flex-direction:column">
          <span style="font-size:18px;line-height:22px;font-weight:700">{label}</span>
          <span class="cap">{range}</span>
        </div>
        <button class="icon-btn" aria-label="Next week" onClick={() => setOffset(offset + 1)}><Icon name="next" /></button>
        {canEdit && <a class="btn outline" href={`#/build/${dates[0]}`} style="margin-left:auto;height:44px;padding:0 14px;font-size:14px;gap:6px"><Icon name="cart" size={20} />Build list</a>}
      </div>

      {failed && !ready && (
        <div class="card" style="padding:12px 16px;display:flex;align-items:center;gap:12px">
          <span style="flex:1">{shown ? "Can't connect right now. This is the week as last seen on this phone; you can change it when you're back online." : "Couldn't load this week."}</span>
          <button class="btn outline sm" onClick={() => { setFailed(false); load(); }}>Try again</button>
        </div>
      )}
      <div class="grid2">
        {dates.map((iso) => {
          const p = byDate[iso];
          const r = p && rById[p.recipe_id];
          const isToday = iso === todayIso;
          const past = iso < todayIso;
          const kind = !p ? 'empty' : p.kind === 'leftovers' ? 'left' : p.kind;
          const src = p?.leftovers_from_id && plan.find((x) => x.id === p.leftovers_from_id);
          const title = !shown ? (failed ? "Couldn't load" : 'Loading…') : !p ? 'Nothing planned' : p.kind === 'out' ? 'Out for dinner' : p.kind === 'leftovers' ? `Leftovers: ${r?.title || 'meal'}` : r?.title || noRecipe(p.recipe_id);
          const sub = !p ? (ready && canEdit && !past ? (eggs && iso === shrove ? 'Pancakes?' : 'Tap to choose') : '') : p.kind === 'out' ? p.note || '' : p.kind === 'leftovers' ? (src ? `From ${LONG[fromIso(src.date).getDay()]}` : '') : [p.locked && 'Locked', p.makes_leftovers && 'Makes leftovers'].filter(Boolean).join(' · ');
          const photo = r?.photo_path && urls[r.photo_path];
          const egg = hunt.includes(iso) && !eggsFound.includes(iso);
          return (
            <div class={`tile-wrap${moving?.from === iso ? ' lifted' : ''}${dropState(iso)}`} data-night={iso}>
            <button class={`tile ${kind === 'empty' ? '' : kind}${isToday ? ' today' : ''}${past ? ' past' : ''}${fresh[iso] != null ? ' pop' : ''}`}
              style={fresh[iso] != null ? `animation-delay:${fresh[iso] * 70}ms` : ''}
              aria-label={`${LONG[fromIso(iso).getDay()]} ${fromIso(iso).getDate()}: ${title}`}
              onPointerDown={(e) => pressStart(e, iso)}
              onContextMenu={(e) => p && canEdit && e.preventDefault()}
              onClick={() => { if (skipClick.current || !shown) return; canEdit && ready ? setOpen(iso) : r && (location.hash = recipeLink(r.id, p)); }}>
              <div class="pic">
                {kind === 'out' ? <Icon name="out" size={32} stroke={1.8} /> : photo ? <img src={photo} alt="" /> : kind === 'empty' ? ready && <Icon name="plus" size={28} /> : <Icon name="bowl" size={30} stroke={1.8} />}
                <span class="day">{isToday ? `Tonight · ${dayLabel(iso)}` : dayLabel(iso)}{p?.locked && <Icon name="lock" size={13} stroke={2.6} />}</span>
                {p?.multiplier === 2 && <span class="badge">×2</span>}
              </div>
              <div class="body">
                <span class="clamp" style="font-size:15px;line-height:19px;font-weight:700;min-height:38px">{title}</span>
                <span class="cap" style={kind === 'left' ? 'color:var(--ink)' : ''}>{sub}</span>
              </div>
            </button>
            {egg && <EasterEgg colour={EGG_COLOURS[hunt.indexOf(iso)]} onFind={() => findEgg(iso)} />}
            </div>
          );
        })}
        <button class="tile fill" disabled={!canEdit || busy || !ready || !emptyFuture} onClick={fill}>
          <span class={busy ? 'roll' : ''} style="display:inline-flex;align-self:flex-start"><Icon name="dice" size={40} stroke={1.8} /></span>
          <span style="font:600 22px/26px var(--display)">{busy ? 'Filling…' : 'Fill the week'}</span>
          <span style="font-size:13px;line-height:17px">{!canEdit ? 'Ask someone with full access' : !ready ? (failed ? "The week hasn't loaded" : 'Waiting for the week to load') : emptyFuture ? 'Fills empty nights, keeps locked ones' : 'Every night is planned'}</span>
        </button>
      </div>

      <section>
        <div class="row-head">
          <h2 style="margin:0;font-size:18px;line-height:24px">{EXTRAS_NAME}</h2>
          {canEdit && ready && <button class="link" style="margin-left:auto" onClick={() => setPickingExtra(true)}>+ Add</button>}
        </div>
        {extras.length ? (
          <ul class="card shop">
            {extras.map((x) => {
              const r = rById[x.recipe_id];
              const photo = r?.photo_path && urls[r.photo_path];
              return (
                <li>
                  {photo ? <img class="thumb" style="width:44px;height:44px" src={photo} alt="" /> : <span class="thumb" style="width:44px;height:44px;background:var(--butter);display:flex;align-items:center;justify-content:center"><Icon name="bowl" size={20} /></span>}
                  <a class="shop-text" href={recipeLink(x.recipe_id, x)} style="text-decoration:none;color:var(--ink)"><span class="nm" style="font-weight:700">{r?.title || noRecipe(x.recipe_id)}</span></a>
                  {canEdit && ready ? (
                    <>
                      <button class="x2" style="height:40px;min-width:52px;font-size:16px" aria-pressed={x.multiplier === 2 ? 'true' : 'false'} aria-label={`Double ${r?.title || 'it'}`} onClick={() => extraRun(() => updateExtra(x.id, { multiplier: x.multiplier === 2 ? 1 : 2 }))}>×2</button>
                      <button class="icon-btn" aria-label={`Remove ${r?.title || 'extra'}`} onClick={() => extraRun(() => removeExtra(x.id))}><Icon name="close" size={18} /></button>
                    </>
                  ) : x.multiplier === 2 ? <span class="qty">×2</span> : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="cap" style="margin:0">Baking, overnight oats and other non-dinners for this week. They don't use a dinner night, and Build list adds their ingredients.</p>
        )}
      </section>

      {pickingExtra && (
        <div class="scrim">
          <section class="sheet full" role="dialog" aria-label="Pick for bake and prep">
            <Recipes pick startFilter="extras" title={`Add to ${EXTRAS_NAME}`} onPick={(r) => { setPickingExtra(false); if (r) extraRun(() => addExtra(household.id, dates[0], r.id)); }} />
          </section>
        </div>
      )}

      {moving && moving.from && (() => {
        const p = byDate[moving.from];
        const t = p?.kind === 'out' ? 'Out for dinner' : rById[p?.recipe_id]?.title || 'Dinner';
        return <div class="night-ghost" aria-hidden="true" style={`left:${moving.x - 80}px;top:${moving.y - 84}px`}>{p?.kind === 'leftovers' ? `Leftovers: ${t}` : t}</div>;
      })()}

      {open && (
        <NightSheet
          date={open} plan={plan} ahead={ahead} recipes={recipes || []} household={household} say={say} recent={recent}
          dates={dates} today={todayIso} onMove={async (to) => { if (await moveTo(open, to)) setOpen(null); }}
          onChange={load} onClose={() => setOpen(null)} />
      )}
    </main>
  );
}

function NightSheet({ date, plan, ahead, recipes, household, say, recent, dates, today, onMove, onChange, onClose }) {
  const row = plan.find((p) => p.date === date);
  const rById = Object.fromEntries(recipes.map((r) => [r.id, r]));
  const recipe = row && rById[row.recipe_id];
  const [picking, setPicking] = useState(false);
  useBack(onClose);
  useBack(() => setPicking(false), picking);
  const [rolling, setRolling] = useState(false);
  const [surprised, setSurprised] = useState(false);
  const [golden, setGolden] = useState(false);
  const [lastYear, setLastYear] = useState(null);
  const [note, setNote] = useState(row?.note || '');
  const urls = usePhotoUrls([recipe?.photo_path]);
  const d = fromIso(date);
  const isToday = date === isoDate(new Date());

  async function run(fn, msg) {
    try { await fn(); await onChange(); if (msg) say(msg); } catch (e) { say(friendly(e), true); }
  }

  const choose = (r) => run(() => planRecipe(household.id, date, r, { multiplier: row?.multiplier || 1, existing: row?.kind === 'cook' ? row : null }));

  // Same night last year (52 weeks ago, so the same day of the week).
  useEffect(() => {
    let live = true;
    supabase.from('meal_plan').select('kind, recipe_id').eq('household_id', household.id).eq('date', lastYearIso(date)).limit(1).maybeSingle()
      .then(({ data }) => { if (live && data?.recipe_id) setLastYear(data); }, () => {});
    return () => { live = false; };
  }, [date, household.id]);

  function surprise() {
    const avoid = new Set([...recent, ...plan.filter((p) => p.recipe_id && p.date !== date).map((p) => p.recipe_id), row?.recipe_id].filter(Boolean));
    const needLeftovers = (household.settings?.leftover_weekdays || []).includes(d.getDay());
    const r = pickRecipe(recipes, { date, avoid, needLeftovers, weekendDays: household.settings?.weekend_weekdays });
    if (!r) return say('Add some recipes first.', true);
    const lucky = eggsOn() && Math.random() < 1 / 25; // now and then it's a golden Chef's pick
    const done = () => { setGolden(lucky); if (lucky) secret('chefs_pick', say); };
    if (!motionOn()) return choose(r).then(done);
    setRolling(true);
    setTimeout(async () => { await choose(r); setRolling(false); setSurprised(true); done(); buzz(lucky ? [15, 40, 15] : 12); }, 450);
  }

  // Shake the phone to Surprise me (only while this night is open).
  const surpriseRef = useRef(surprise);
  surpriseRef.current = surprise;
  useEffect(() => {
    if (!eggsOn() || picking || row?.kind === 'out' || typeof DeviceMotionEvent === 'undefined') return;
    let hits = [], last = 0;
    const onMotion = (e) => {
      const a = e.acceleration?.x != null ? e.acceleration : null;
      if (!a) return;
      const force = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      const t = Date.now();
      if (force < 15 || t - last < 1500) return;
      hits = hits.filter((h) => t - h < 700).concat(t);
      if (hits.length >= 2) { last = t; hits = []; secret('shake', say); surpriseRef.current(); }
    };
    addEventListener('devicemotion', onMotion);
    return () => removeEventListener('devicemotion', onMotion);
  }, [picking, row?.kind]);

  async function setOut(on) {
    if (on) {
      await run(async () => {
        if (row?.id) await supabase.from('meal_plan').delete().eq('leftovers_from_id', row.id);
        await upsertNight(household.id, date, { kind: 'out', recipe_id: null, leftovers_from_id: null, multiplier: 1, makes_leftovers: false, note: note || null });
      });
    } else {
      await run(() => clearNight(row));
    }
  }

  // Later nights (within the next 6) that could take leftovers from this one.
  const later = Array.from({ length: 6 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i + 1); return isoDate(x); });
  const nights = [...plan, ...ahead];
  const mine = nights.filter((p) => row && p.leftovers_from_id === row.id).map((p) => p.date);
  const leftoverDate = row?.kind === 'leftovers' && plan.find((p) => p.id === row.leftovers_from_id);

  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      {picking ? (
        <section class="sheet full" role="dialog" aria-label="Pick a recipe">
          <Recipes pick startFilter="dinner" onPick={(r) => { setPicking(false); if (r) choose(r); }} />
        </section>
      ) : (
        <section class="sheet" role="dialog" aria-label={`${LONG[d.getDay()]} ${d.getDate()}`}>
          <div class="handle" />
          <div class="row-head">
            <div style="display:flex;flex-direction:column">
              <h2 style="margin:0;font:600 24px/30px var(--display)">{LONG[d.getDay()]} {d.getDate()}</h2>
              {isToday && <span class="cap">Tonight</span>}
            </div>
            <button class="icon-btn" style="margin-left:auto" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
          </div>

          {row?.kind === 'cook' && recipe && (
            <a key={recipe.id} href={recipeLink(recipe.id, row)} class={`listrow${surprised ? ' pop' : ''}${golden ? ' golden' : ''}`} style="min-height:72px;background:var(--surface);border-radius:16px;padding:8px;border:0;position:relative">
              {golden && <span class="chef-stamp">Chef's pick</span>}
              {urls[recipe.photo_path] ? <img class="thumb" style="width:72px;height:56px" src={urls[recipe.photo_path]} alt="" /> : <span class="thumb" style="width:72px;height:56px;background:var(--duck);display:flex;align-items:center;justify-content:center"><Icon name="bowl" /></span>}
              <span style="display:flex;flex-direction:column"><span style="font-weight:700">{recipe.title}</span><span class="cap">Tap to open the recipe</span></span>
              <span style="margin-left:auto"><Icon name="next" size={20} /></span>
            </a>
          )}
          {lastYear && lastYear.recipe_id !== row?.recipe_id && rById[lastYear.recipe_id] && (
            <div class="cap" style="display:flex;align-items:center;gap:8px;font-size:14px;line-height:20px">
              <span style="flex:1">This night last year: <strong style="color:var(--ink)">{lastYear.kind === 'leftovers' ? 'Leftovers: ' : ''}{rById[lastYear.recipe_id].title}</strong></span>
              {row?.kind !== 'out' && <button class="link" style="padding:0 4px" onClick={() => choose(rById[lastYear.recipe_id])}>Have it again</button>}
            </div>
          )}
          {row?.kind === 'leftovers' && (
            <p style="margin:0;padding:12px;border-radius:16px;background:var(--butter)"><strong>Leftovers: {recipe?.title || 'meal'}</strong>{leftoverDate ? <span> from {LONG[fromIso(leftoverDate.date).getDay()]}</span> : null}. Nothing to buy for tonight.</p>
          )}

          {row?.kind !== 'out' && (
            <div class="grid2" style="gap:8px">
              <button class="btn outline" style="height:48px;font-size:15px" onClick={() => setPicking(true)}><Icon name="search" size={20} />Pick a recipe</button>
              <button class="btn outline" style="height:48px;font-size:15px" onClick={surprise} disabled={rolling}><span class={rolling ? 'roll' : ''} style="display:inline-flex"><Icon name="dice" size={20} stroke={1.8} /></span>Surprise me</button>
            </div>
          )}

          <div>
            <div class="srow">
              <Icon name="out" /><span style="display:flex;flex-direction:column"><span>Out for dinner</span><span class="cap">No cooking, nothing to buy</span></span>
              <button class="switch" role="switch" aria-checked={row?.kind === 'out' ? 'true' : 'false'} aria-label="Out for dinner" onClick={() => setOut(row?.kind !== 'out')} />
            </div>
            {row?.kind === 'out' && (
              <div class="srow" style="padding:8px 0 8px 34px">
                <label class="sr" for="note">Note</label>
                <input id="note" class="field" maxLength={80} placeholder="e.g. Dinner at Nan's" value={note} onInput={(e) => setNote(e.currentTarget.value)} onBlur={() => note !== (row.note || '') && run(() => updateNight(row, { note: note || null }))} />
              </div>
            )}
            {row && date >= today && (
              <div class="srow" style="flex-wrap:wrap;gap:8px 12px">
                <Icon name="move" /><span style="display:flex;flex-direction:column;flex:1"><span>Move to</span><span class="cap">Or press and hold the meal on the week and drag it</span></span>
                <div class="move-days" role="group" aria-label="Move to another night">
                  {dates.filter((d) => d !== date && d >= today).map((d) => (
                    <button class="chipbtn" onClick={() => onMove(d)} aria-label={`Move to ${dayName(d)}${plan.some((p) => p.date === d) ? ' (swap)' : ''}`}>
                      {dayName(d).slice(0, 3)}{plan.some((p) => p.date === d) ? <Icon name="swap" size={14} stroke={2.4} /> : null}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {row && (
              <div class="srow">
                <Icon name="lock" /><span style="display:flex;flex-direction:column"><span>Lock this night</span><span class="cap">Fill the week won't change it</span></span>
                <button class="switch" role="switch" aria-checked={row.locked ? 'true' : 'false'} aria-label="Lock this night" onClick={() => run(() => updateNight(row, { locked: !row.locked }))} />
              </div>
            )}
            {row?.kind === 'cook' && (
              <>
                <div class="srow">
                  <span style="width:24px;text-align:center;font:600 16px var(--display)">×2</span><span style="display:flex;flex-direction:column"><span>Double it</span><span class="cap">{recipe ? `Serves ${recipe.servings * 2} · ` : ''}shopping doubles too</span></span>
                  <button class="switch" role="switch" aria-checked={row.multiplier === 2 ? 'true' : 'false'} aria-label="Double it" onClick={() => run(() => updateNight(row, { multiplier: row.multiplier === 2 ? 1 : 2 }))} />
                </div>
                <div class="srow" style={row.makes_leftovers ? 'border-bottom:0' : ''}>
                  <Icon name="bowl" /><span style="display:flex;flex-direction:column"><span>Make leftovers</span><span class="cap">Pick the night(s) you'll eat them</span></span>
                  <button class="switch" role="switch" aria-checked={row.makes_leftovers ? 'true' : 'false'} aria-label="Make leftovers"
                    onClick={() => run(async () => { if (row.makes_leftovers) await setLeftoverNights(household.id, row, [], nights); await updateNight(row, { makes_leftovers: !row.makes_leftovers }); })} />
                </div>
                {row.makes_leftovers && (
                  <div style="padding-left:34px;display:flex;flex-direction:column;gap:6px">
                    <div role="group" aria-label="Leftovers nights" style="display:flex;gap:6px">
                      {later.map((iso) => {
                        const on = mine.includes(iso);
                        const blocked = leftoversBlocked(nights, iso, row);
                        return (
                          <button class="chipbtn butter" style="flex:1;padding:0;height:44px" aria-pressed={on ? 'true' : 'false'} disabled={!!blocked} title={blocked || ''}
                            onClick={() => run(() => setLeftoverNights(household.id, row, on ? mine.filter((x) => x !== iso) : [...mine, iso], nights))}>
                            {on ? '✓ ' : ''}{DAY[fromIso(iso).getDay()]}
                          </button>
                        );
                      })}
                    </div>
                    <span class="cap">Nights already planned, locked or out are greyed out.</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div style="display:flex;gap:8px;align-items:center">
            {row && <button class="link" onClick={() => run(() => clearNight(row), 'Night cleared').then(onClose)}>Clear this night</button>}
            <button class="btn" style="margin-left:auto;min-width:120px" onClick={onClose}>Done</button>
          </div>
        </section>
      )}
    </div>
  );
}
