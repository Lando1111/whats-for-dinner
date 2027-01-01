// Doubled amounts, Build list and the week being planned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklistLines } from '../src/lib/checklist.js';
import { weekRange, weekName, weeksFromNow, rememberWeek, rememberedOffset } from '../src/lib/week.js';
import { readDraft, saveDraft, clearDraft } from '../src/lib/drafts.js';
import { friendly } from '../src/lib/supabase.js';

const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = box();
globalThis.sessionStorage = box();

const chicken = (id, quantity) => ({ id, title: id, measure_system: 'AU', ingredients: [{ name: 'Chicken thigh', quantity, unit: 'g' }] });
const recipes = [chicken('curry', 600), chicken('pie', 400)];
const sources = [{ recipe_id: 'curry', multiplier: 1 }, { recipe_id: 'pie', multiplier: 1 }];

test('Build list: with nothing on the list, the same item is added up across recipes', () => {
  const lines = checklistLines({ sources, recipes });
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0].amt, { q: 1, unit: 'kg' });
  assert.equal(lines[0].have, false);
});

test('Build list: what the list already has for a recipe is kept apart from what is still needed', () => {
  const onList = [{ name: 'chicken thigh', quantity: 600, unit: 'g', recipe_ids: ['curry'] }];
  const lines = checklistLines({ sources, recipes, onList });
  assert.deepEqual(lines.map((l) => [l.have, l.amt.q, l.amt.unit, [...l.recipes]]), [[true, 600, 'g', ['curry']], [false, 400, 'g', ['pie']]]);
});

test('Build list: an item added by hand does not count as there for a recipe', () => {
  const lines = checklistLines({ sources, recipes, onList: [{ name: 'Chicken thigh', quantity: 1, unit: 'kg', recipe_ids: [] }] });
  assert.deepEqual(lines.map((l) => l.have), [false]);
});

test('week names and dates, across a month, a year and daylight saving', () => {
  assert.equal(weekRange('2026-12-28', '2027-01-03'), 'Mon 28 Dec – Sun 3 Jan');
  assert.equal(weekRange('2027-01-04', '2027-01-10'), 'Mon 4 – Sun 10 Jan');
  assert.equal(weeksFromNow(new Date(2027, 3, 5), new Date(2027, 3, 4)), 1); // clocks go back on 4 April 2027
  assert.equal(weekName(1), 'Next week');
  assert.equal(weekName(-3), '3 weeks ago');
});

test('the week on screen is remembered until the day changes', () => {
  const friday = new Date(2027, 0, 1, 9);
  assert.equal(rememberedOffset(friday), 0);
  rememberWeek(new Date(2027, 0, 6), friday);
  assert.equal(rememberedOffset(friday), 1);
  assert.equal(rememberedOffset(new Date(2027, 0, 2, 9)), 0);
});

test('drafts are kept apart, and can be cleared', () => {
  saveDraft('a', { r: 1 });
  saveDraft('b', { r: 2 });
  clearDraft('a');
  assert.equal(readDraft('a'), null);
  assert.deepEqual(readDraft('b'), { r: 2 });
  assert.equal(readDraft('b', 0), null);
});

test('an expired invite says so, and a sign-in code keeps its own message', () => {
  assert.match(friendly({ message: 'This invite link has expired or already been used' }), /invite link has expired.*Ask for a new one/);
  assert.match(friendly({ message: 'Token has expired or is invalid' }), /code/);
});
