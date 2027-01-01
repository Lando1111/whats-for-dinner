// The "tick what's missing" list: what the recipes need, added up, and what the shopping list already has.
import { convertLine, mergeKey } from './units.js';

// Same unit family can be added up: g with kg, ml with L.
export function addAmounts(a, b) {
  if (a.q == null || b.q == null) return { q: a.q ?? b.q, unit: a.unit ?? b.unit };
  const base = (x) => (x.unit === 'kg' ? { q: x.q * 1000, unit: 'g' } : x.unit === 'l' ? { q: x.q * 1000, unit: 'ml' } : x);
  const A = base(a); const B = base(b);
  if (A.unit !== B.unit) return null;
  const q = A.q + B.q;
  if (A.unit === 'g' && q >= 1000) return { q: q / 1000, unit: 'kg' };
  if (A.unit === 'ml' && q >= 1000) return { q: q / 1000, unit: 'l' };
  return { q, unit: A.unit };
}
export const family = (u) => (u === 'kg' ? 'g' : u === 'l' ? 'ml' : u || '');
export const itemKey = (i) => mergeKey(i.name, family(i.unit));

/**
 * sources: [{ recipe_id, multiplier }]. onList: the shopping list's items still to buy.
 * Amounts the list already has for a recipe get their own line (`have`), apart from what other recipes
 * still need, so ticking everything else can't buy them twice.
 */
export function checklistLines({ sources, recipes, onList = [], prefs = {} }) {
  const rById = Object.fromEntries(recipes.map((r) => [r.id, r]));
  const listed = new Set(onList.flatMap((i) => (i.recipe_ids || []).map((id) => `${itemKey(i)}|${id}`)));
  const merged = new Map();
  for (const src of sources) {
    const r = rById[src.recipe_id];
    if (!r) continue;
    for (const ing of r.ingredients) {
      const amt = convertLine(ing, { system: r.measure_system, prefs, multiplier: src.multiplier || 1 });
      const key = mergeKey(ing.name, family(amt.unit));
      const have = listed.has(`${key}|${r.id}`);
      const id = `${key}${have ? '|have' : ''}`;
      const prev = merged.get(id);
      if (prev) { prev.amt = addAmounts(prev.amt, amt) || prev.amt; prev.recipes.add(r.id); } else merged.set(id, { id, key, name: ing.name, amt, have, recipes: new Set([r.id]) });
    }
  }
  return [...merged.values()];
}
