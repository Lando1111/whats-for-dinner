// Data access shared by screens: recipes cache, photos, helpers.
import { useEffect, useState } from 'preact/hooks';
import { supabase } from './supabase.js';
import { parseNumber } from './parse.js';
import { read, write, COPIES } from './saved.js';
import { onWake } from './wake.js';

// ---------- recipes store (module-level cache + subscribers) ----------
let recipes = null;
let householdId = null;
let loading = null;
let loadNo = 0;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn(recipes));

// Open a household's recipes: the copy saved on this phone first, then the latest.
export function openRecipes(id) {
  if (id === householdId) return;
  householdId = id;
  const saved = read(COPIES.recipes);
  recipes = saved?.household_id === id ? saved.rows : null;
  emit();
  refreshRecipes().catch(() => {});
}

export function refreshRecipes() {
  const no = ++loadNo;
  const id = householdId;
  const run = (async () => {
    const { data, error } = await supabase
      .from('recipes')
      .select('*, ingredients(id, position, quantity, unit, name, note, garnish)')
      .eq('household_id', id)
      .order('title');
    if (error) throw error;
    if (no !== loadNo) return loading || recipes; // a later refresh has taken over
    const rows = data.map((r) => ({ ...r, ingredients: (r.ingredients || []).sort((a, b) => a.position - b.position) }));
    if (JSON.stringify(rows) !== JSON.stringify(recipes)) {
      recipes = rows;
      write(COPIES.recipes, { household_id: id, rows });
      emit();
    }
    return recipes;
  })().finally(() => { if (loading === run) loading = null; });
  loading = run;
  return run;
}

export function useRecipes() {
  const [list, setList] = useState(recipes);
  useEffect(() => {
    subs.add(setList);
    setList(recipes);
    if (!recipes && !loading && householdId) refreshRecipes().catch(() => {});
    return () => subs.delete(setList);
  }, []);
  return list;
}

export const recipeById = (id) => (recipes || []).find((r) => r.id === id) || null;
export function closeRecipes() { recipes = null; householdId = null; loading = null; loadNo++; }

// The plan can name a recipe this phone hasn't got yet (added on the other phone). Fetch the recipes
// again when that happens. True while checking.
export function useMissingRecipes(ids) {
  const missing = recipes ? [...new Set(ids.filter((id) => id && !recipeById(id)))].sort().join('|') : '';
  const [checked, setChecked] = useState('');
  useEffect(() => {
    if (!missing) return;
    let live = true;
    const done = () => { if (live) setChecked(missing); };
    refreshRecipes().then(done, done);
    return () => { live = false; };
  }, [missing]);
  return !!missing && checked !== missing;
}

// The ingredient rows to save: main ingredients first, then the garnish & toppings.
export function ingredientRows(lines) {
  return [...lines.filter((l) => !l.garnish), ...lines.filter((l) => l.garnish)]
    .filter((l) => (l.name || '').trim())
    .map((l, i) => ({
      position: i,
      quantity: typeof l.quantity === 'number' ? l.quantity : parseNumber(String(l.quantity ?? '')),
      unit: (l.unit || '').trim() || null,
      name: l.name.trim(),
      note: (l.note || '').trim() || null,
      garnish: !!l.garnish
    }));
}

// Saves the recipe and its ingredients in one database call, all or nothing. A new recipe brings its
// own id, so saving again after a dropped connection can't make a second copy.
export async function saveRecipe(recipe, lines, householdId, isNew) {
  const rows = ingredientRows(lines);
  const long = rows.find((l) => l.name.length > 120);
  if (long) throw new Error(`"${long.name.slice(0, 30)}…" is too long. Put a comma after the ingredient's name, then the rest.`);
  const { error } = await supabase.rpc('save_recipe', {
    p_id: recipe.id,
    p_new: !!isNew,
    p_recipe: {
      household_id: householdId,
      title: recipe.title.trim(),
      servings: recipe.servings || 4,
      method: recipe.method,
      seasons: recipe.seasons?.length ? recipe.seasons : ['all'],
      protein: recipe.protein || null,
      occasions: recipe.occasions || [],
      makes_leftovers: !!recipe.makes_leftovers,
      measure_system: recipe.measure_system || 'AU',
      meal_type: recipe.meal_type || 'dinner',
      source_url: recipe.source_url || null,
      source_note: recipe.source_note || null
    },
    p_ingredients: rows
  });
  if (error) throw error;
  await refreshRecipes();
  return recipe.id;
}

export async function deleteRecipe(recipe) {
  const { error } = await supabase.from('recipes').delete().eq('id', recipe.id);
  if (error) throw error;
  if (recipe.photo_path) await supabase.storage.from('recipe-photos').remove([recipe.photo_path]);
  await refreshRecipes();
}

// ---------- photos ----------
// Shrink to about 1200 px on the long side, WebP, before uploading.
export async function resizePhoto(file, max = 1200) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const type = canvas.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, 0.82));
}

export async function setRecipePhoto(recipe, file, householdId) {
  const blob = await resizePhoto(file);
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${householdId}/${recipe.id}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from('recipe-photos').upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from('recipes').update({ photo_path: path }).eq('id', recipe.id);
  if (error) throw error;
  if (recipe.photo_path) await supabase.storage.from('recipe-photos').remove([recipe.photo_path]);
  await refreshRecipes();
}

const urlCache = new Map(); // path → { url, until }
export async function photoUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths.filter(Boolean))].filter((p) => !(urlCache.get(p)?.until > now));
  if (need.length) {
    const { data } = await supabase.storage.from('recipe-photos').createSignedUrls(need, 60 * 60 * 6);
    (data || []).forEach((d) => d.signedUrl && urlCache.set(d.path, { url: d.signedUrl, until: now + 1000 * 60 * 60 * 5 }));
  }
  return Object.fromEntries(paths.filter(Boolean).map((p) => [p, urlCache.get(p)?.url]));
}

export function usePhotoUrls(paths) {
  const key = paths.filter(Boolean).sort().join('|');
  const [urls, setUrls] = useState({});
  useEffect(() => {
    if (!key) return;
    let live = true;
    const get = () => photoUrls(key.split('|')).then((u) => live && setUrls(u)).catch(() => {});
    get();
    const stop = onWake(get);
    return () => { live = false; stop(); };
  }, [key]);
  return urls;
}

// ---------- seasons ----------
export const SEASON_LIST = [['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter'], ['spring', 'Spring'], ['all', 'All year']];
export const PROTEINS = [['beef', 'Beef'], ['chicken', 'Chicken'], ['lamb', 'Lamb'], ['pork', 'Pork'], ['fish', 'Fish & seafood'], ['vegetarian', 'Vegetarian']];
export const PROTEIN_LABEL = Object.fromEntries(PROTEINS);
export const MEAL_TYPES = [['dinner', 'Dinner'], ['baking', 'Baking'], ['breakfast', 'Breakfast'], ['snack', 'Snack'], ['dessert', 'Dessert'], ['side', 'Side']];
export const MEAL_TYPE_LABEL = Object.fromEntries(MEAL_TYPES);
export const isDinner = (r) => !r.meal_type || r.meal_type === 'dinner';
// What the weekly non-dinner list is called in the app. Change here to rename it everywhere.
// When a meal suits. Weeknight = quicker; weekend = longer cooks (Fill the week uses both).
export const OCCASIONS = [['weeknight', 'Weeknight'], ['weekend', 'Weekend'], ['hosting', 'Hosting'], ['slow_cook', 'Slow cooking']];
export const OCCASION_LABEL = Object.fromEntries(OCCASIONS);
export const DEFAULT_WEEKEND = [6, 0]; // Saturday and Sunday nights

export const EXTRAS_NAME = 'Bake & prep';
export function seasonNow(d = new Date()) {
  const m = d.getMonth(); // southern hemisphere
  return m === 11 || m <= 1 ? 'summer' : m <= 4 ? 'autumn' : m <= 7 ? 'winter' : 'spring';
}
export const inSeason = (r, season = seasonNow()) => !r.seasons?.length || r.seasons.includes('all') || r.seasons.includes(season);
export function seasonsText(seasons) {
  if (!seasons?.length || seasons.includes('all')) return 'All year';
  return SEASON_LIST.filter(([v]) => seasons.includes(v)).map(([, l]) => l).join(' · ');
}

// Local date as YYYY-MM-DD (not UTC).
export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fromIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
