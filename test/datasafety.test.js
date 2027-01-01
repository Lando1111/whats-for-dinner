// Saving must never lose or change what's already there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editQty } from '../src/lib/units.js';
import { parseNumber } from '../src/lib/parse.js';
import { ingredientRows } from '../src/lib/data.js';
import { planFill, leftoversBlocked } from '../src/lib/plan.js';
import { readAll, backupName } from '../src/lib/backup.js';

test('opening and saving a recipe keeps every amount', () => {
  for (const q of [0.05, 0.1, 0.2, 0.4, 0.6, 0.9, 1.2, 1.35, 2.25, 9.99, 12.5, 250, 1234.5]) assert.equal(parseNumber(editQty(q)), q, String(q));
});

test('edit boxes still show real fractions', () => {
  assert.equal(editQty(0.5), '½');
  assert.equal(editQty(1.75), '1¾');
  assert.equal(editQty(0.333), '⅓');
  assert.equal(editQty(2 / 3), '⅔');
  assert.equal(editQty(3), '3');
  assert.equal(editQty(null), '');
});

test('ingredient rows: blanks dropped, garnish last, amounts read', () => {
  const rows = ingredientRows([{ name: 'lime', garnish: true, quantity: '1' }, { name: ' ' }, { name: ' mince ', quantity: '1.2', unit: 'kg', note: '' }]);
  assert.deepEqual(rows, [
    { position: 0, quantity: 1.2, unit: 'kg', name: 'mince', note: null, garnish: false },
    { position: 1, quantity: 1, unit: null, name: 'lime', note: null, garnish: true }
  ]);
});

test('Fill the week only chooses empty nights', () => {
  const recipes = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, meal_type: 'dinner', seasons: ['all'], occasions: [] }));
  const weekDates = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'];
  const plan = [{ date: '2027-01-04', kind: 'cook', recipe_id: 'a', locked: true }, { date: '2027-01-06', kind: 'out' }];
  assert.deepEqual(planFill({ recipes, weekDates, plan, recent: [], settings: {} }).map((p) => p.date), ['2027-01-05', '2027-01-07']);
});

test('leftovers only go on a free night, or one this meal already has', () => {
  const source = { id: 's' };
  const plan = [
    { date: '2027-01-04', kind: 'cook', locked: true }, { date: '2027-01-05', kind: 'out' }, { date: '2027-01-06', kind: 'cook' },
    { date: '2027-01-07', kind: 'leftovers', leftovers_from_id: 'x' }, { date: '2027-01-08', kind: 'leftovers', leftovers_from_id: 's' }
  ];
  const why = (d) => leftoversBlocked(plan, d, source);
  assert.deepEqual(['04', '05', '06', '07', '08', '09'].map((d) => why(`2027-01-${d}`)), ['locked', 'out', 'planned', 'other leftovers', null, null]);
});

test('a backup reads past the first page', async () => {
  const all = Array.from({ length: 25 }, (_, i) => i);
  assert.deepEqual(await readAll(async (a, b) => all.slice(a, b + 1), 10), all);
  assert.deepEqual(await readAll(async (a, b) => all.slice(0, 20).slice(a, b + 1), 10), all.slice(0, 20));
  assert.equal(backupName(new Date(2027, 0, 1)), 'whats-for-dinner-backup-2027-01-01.json');
});
