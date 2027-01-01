// Week plan: reading and writing nights, leftovers, and the random picker.
import { supabase } from './supabase.js';
import { read, write, COPIES } from './saved.js';
import { isoDate, fromIso, inSeason, seasonNow, isDinner, DEFAULT_WEEKEND } from './data.js';

export async function loadPlan(householdId, fromIso, toIso) {
  const { data, error } = await supabase.from('meal_plan').select('*').eq('household_id', householdId).gte('date', fromIso).lte('date', toIso).order('date');
  if (error) throw error;
  return data;
}

// Weeks as last seen on this phone (the last few opened), for looking at without reception.
export function savedWeek(householdId, monday) {
  const c = read(COPIES.weeks);
  return (c?.household_id === householdId && c.weeks.find((w) => w.monday === monday)) || null;
}
export function saveWeek(householdId, monday, plan, extras) {
  const c = read(COPIES.weeks);
  const others = c?.household_id === householdId ? c.weeks.filter((w) => w.monday !== monday) : [];
  write(COPIES.weeks, { household_id: householdId, weeks: [...others, { monday, plan, extras }].slice(-6) });
}

export async function upsertNight(householdId, date, fields) {
  const { data, error } = await supabase
    .from('meal_plan')
    .upsert({ household_id: householdId, date, ...fields }, { onConflict: 'household_id,date' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Plan a night only if nothing is there yet. Returns false, and changes nothing, if it's already planned
// (for example on the other phone a moment ago).
export async function addNight(householdId, date, fields) {
  const { data, error } = await supabase
    .from('meal_plan')
    .upsert({ household_id: householdId, date, ...fields }, { onConflict: 'household_id,date', ignoreDuplicates: true })
    .select();
  if (error) throw error;
  return data.length > 0;
}

// Put a recipe on a night. Leftovers nights that came from this night follow the new recipe.
export async function planRecipe(householdId, date, recipe, { multiplier = 1, existing = null } = {}) {
  const row = await upsertNight(householdId, date, {
    kind: 'cook',
    recipe_id: recipe.id,
    multiplier,
    makes_leftovers: existing?.kind === 'cook' && existing.recipe_id === recipe.id ? existing.makes_leftovers : !!recipe.makes_leftovers,
    note: null,
    leftovers_from_id: null
  });
  if (existing?.id) await supabase.from('meal_plan').update({ recipe_id: recipe.id }).eq('leftovers_from_id', existing.id);
  return row;
}

export async function clearNight(row) {
  if (!row?.id) return;
  await supabase.from('meal_plan').delete().eq('leftovers_from_id', row.id);
  const { error } = await supabase.from('meal_plan').delete().eq('id', row.id);
  if (error) throw error;
}

export async function updateNight(row, fields) {
  const { error } = await supabase.from('meal_plan').update(fields).eq('id', row.id);
  if (error) throw error;
}

// Make the chosen nights the leftovers of `source`; remove any it no longer has.
export async function setLeftoverNights(householdId, source, dates, plan) {
  const current = plan.filter((p) => p.leftovers_from_id === source.id);
  for (const p of current) {
    if (dates.includes(p.date)) continue;
    const { error } = await supabase.from('meal_plan').delete().eq('id', p.id);
    if (error) throw error;
  }
  for (const date of dates) {
    if (current.some((p) => p.date === date)) continue;
    const added = await addNight(householdId, date, { kind: 'leftovers', recipe_id: source.recipe_id, leftovers_from_id: source.id, multiplier: 1, makes_leftovers: false, locked: false, note: null });
    if (!added) throw new Error('That night is already planned. Clear it first to use it for leftovers.');
  }
}

// Why a night can't take leftovers from `source` (null = it can). `plan` must cover the nights after the week too.
export function leftoversBlocked(plan, date, source) {
  const p = plan.find((x) => x.date === date);
  if (!p || (source && p.leftovers_from_id === source.id)) return null;
  if (p.locked) return 'locked';
  if (p.kind === 'out') return 'out';
  if (p.kind === 'leftovers') return 'other leftovers';
  return 'planned';
}

// ---------- random picks ----------
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/**
 * Choose a recipe for one night.
 * avoid: recipe ids used recently or elsewhere this week. needLeftovers: only recipes that make leftovers.
 */
// Does a recipe suit this night? Weekend nights suit Weekend or Slow cooking recipes; other nights
// suit Weeknight ones. A recipe tagged only for the other kind of night "clashes"; untagged ones suit any night.
export function nightFit(recipe, date, weekendDays = DEFAULT_WEEKEND) {
  if (!date) return 'any';
  const o = recipe.occasions || [];
  const weekend = weekendDays.includes(fromIso(date).getDay());
  const forWeekend = o.includes('weekend') || o.includes('slow_cook');
  const forWeeknight = o.includes('weeknight');
  if (weekend ? forWeekend : forWeeknight) return 'fits';
  if (weekend ? forWeeknight : forWeekend) return 'clashes';
  return 'any';
}

export function pickRecipe(recipes, { date, avoid = new Set(), needLeftovers = false, wantVeg = false, weekendDays = DEFAULT_WEEKEND } = {}) {
  const season = seasonNow(date ? fromIso(date) : new Date());
  recipes = recipes.filter(isDinner);
  let pool = recipes.filter((r) => (!needLeftovers || r.makes_leftovers) && (!wantVeg || r.protein === 'vegetarian'));
  if (!pool.length && needLeftovers) pool = recipes.filter((r) => !wantVeg || r.protein === 'vegetarian');
  if (!pool.length) pool = recipes;
  const fresh = (r) => !avoid.has(r.id);
  const fit = (r) => nightFit(r, date, weekendDays);
  const tiers = [
    pool.filter((r) => fresh(r) && fit(r) === 'fits' && inSeason(r, season)),
    pool.filter((r) => fresh(r) && fit(r) === 'fits'),
    pool.filter((r) => fresh(r) && fit(r) === 'any' && inSeason(r, season)),
    pool.filter((r) => fresh(r) && fit(r) === 'any'),
    pool.filter((r) => fresh(r) && inSeason(r, season)),
    pool.filter(fresh),
    pool
  ];
  const tier = tiers.find((t) => t.length) || [];
  return shuffle(tier)[0] || null;
}

/**
 * Fill every empty, unlocked night of the week.
 * Returns [{ date, recipe }] to save. Respects leftover weekdays, no-repeat weeks and minimum vegetarian nights.
 */
export function planFill({ recipes, weekDates, plan, recent, settings }) {
  recipes = recipes.filter(isDinner);
  const leftoverDays = settings?.leftover_weekdays || [];
  const minVeg = settings?.min_veg_nights || 0;
  const weekendDays = settings?.weekend_weekdays || DEFAULT_WEEKEND;
  const byDate = Object.fromEntries(plan.map((p) => [p.date, p]));
  const avoid = new Set([...recent, ...plan.filter((p) => p.recipe_id).map((p) => p.recipe_id)]);
  const empty = weekDates.filter((d) => !byDate[d]);
  const recipeById = Object.fromEntries(recipes.map((r) => [r.id, r]));
  let vegCount = plan.filter((p) => p.kind === 'cook' && recipeById[p.recipe_id]?.protein === 'vegetarian').length;
  const hasVeg = recipes.some((r) => r.protein === 'vegetarian');
  const out = [];
  const order = [...empty].sort((a, b) => (leftoverDays.includes(fromIso(b).getDay()) ? 1 : 0) - (leftoverDays.includes(fromIso(a).getDay()) ? 1 : 0));
  let vegStillNeeded = Math.max(0, minVeg - vegCount);
  order.forEach((date, i) => {
    const remaining = order.length - i;
    const needLeftovers = leftoverDays.includes(fromIso(date).getDay());
    const wantVeg = hasVeg && vegStillNeeded > 0 && (vegStillNeeded >= remaining || Math.random() < vegStillNeeded / remaining + 0.2);
    const recipe = pickRecipe(recipes, { date, avoid, needLeftovers, wantVeg, weekendDays });
    if (!recipe) return;
    avoid.add(recipe.id);
    if (recipe.protein === 'vegetarian') vegStillNeeded = Math.max(0, vegStillNeeded - 1);
    out.push({ date, recipe });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function weekDatesFrom(start) {
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return isoDate(d); });
}

// ---------- extras: non-dinner recipes for the week (baking, overnight oats…) ----------
export async function loadExtras(householdId, weekStartIso) {
  const { data, error } = await supabase.from('week_extras').select('*').eq('household_id', householdId).eq('week_start', weekStartIso).order('created_at');
  if (error) throw error;
  return data;
}
export async function addExtra(householdId, weekStartIso, recipeId, multiplier = 1) {
  const { error } = await supabase.from('week_extras').insert({ household_id: householdId, week_start: weekStartIso, recipe_id: recipeId, multiplier });
  if (error) throw error;
}
export async function updateExtra(id, fields) {
  const { error } = await supabase.from('week_extras').update(fields).eq('id', id);
  if (error) throw error;
}
export async function removeExtra(id) {
  const { error } = await supabase.from('week_extras').delete().eq('id', id);
  if (error) throw error;
}
// Monday of the week containing a date.
export function mondayOf(d = new Date()) {
  const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x;
}

// Move a night to another date; if that date is planned, the two swap (one database call, all or nothing).
export async function moveNight(row, to) {
  const { error } = await supabase.rpc('move_night', { p_id: row.id, p_to: to });
  if (error) throw error;
}
