import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isShortLife, nightsFor, nightsLabel, forNight } from '../src/lib/fresh.js';

test('short shelf life items', () => {
  const yes = ['beef mince', 'chicken thighs', 'salmon fillets', 'prawns', 'sausages', 'baby spinach', 'spinach', 'rocket', 'cos lettuce',
    'fresh coriander', 'basil', 'mint', 'mushrooms', 'strawberries', 'bean sprouts', 'asparagus', 'green beans', 'broccolini',
    'spring onions', 'avocado', 'cream', 'thickened cream', 'ricotta', 'bocconcini', 'fresh pasta', 'ham', 'salad mix'];
  const no = ['dried basil', 'chicken stock', 'onion', 'potatoes', 'carrots', 'garlic', 'rice', 'milk', 'cheddar', 'cream cheese',
    'sour cream', 'ice cream', 'coconut cream', 'frozen peas', 'frozen chicken', 'tinned tuna', 'basil pesto', 'coriander seeds',
    'ground coriander', 'salad dressing', 'olive oil', ''];
  assert.deepEqual(yes.filter((n) => !isShortLife(n)), []);
  assert.deepEqual(no.filter((n) => isShortLife(n)), []);
});

const plan = [
  { date: '2026-12-06', kind: 'cook', recipe_id: 'a' },
  { date: '2026-12-10', kind: 'cook', recipe_id: 'a' },
  { date: '2026-12-17', kind: 'cook', recipe_id: 'a' },
  { date: '2026-12-12', kind: 'cook', recipe_id: 'b' },
  { date: '2026-12-11', kind: 'leftovers', recipe_id: 'b' },
  { date: '2026-12-08', kind: 'out', recipe_id: null }
];

test('nights come from the first planned night per recipe, from today on', () => {
  assert.deepEqual(nightsFor(['a'], plan, '2026-12-07'), ['2026-12-10']);
  assert.deepEqual(nightsFor(['b', 'a'], plan, '2026-12-07'), ['2026-12-10', '2026-12-12']);
  assert.deepEqual(nightsFor(['c'], plan, '2026-12-07'), []);
  assert.deepEqual(nightsFor([], plan, '2026-12-07'), []);
  assert.deepEqual(nightsFor(null, null, '2026-12-07'), []);
});

test('night labels', () => {
  assert.equal(nightsLabel(['2026-12-10'], '2026-12-07'), 'Thu 10 Dec');
  assert.equal(nightsLabel(['2026-12-07'], '2026-12-07'), 'tonight');
  assert.equal(nightsLabel(['2026-12-08'], '2026-12-07'), 'tomorrow');
  assert.equal(nightsLabel(['2026-12-08', '2026-12-12'], '2026-12-07'), 'tomorrow & Sat 12 Dec');
  assert.equal(nightsLabel(['2026-12-10', '2026-12-12'], '2026-12-07'), 'Thu 10 & Sat 12 Dec');
  assert.equal(nightsLabel(['2026-12-29', '2027-01-02'], '2026-12-27'), 'Tue 29 Dec & Sat 2 Jan');
  assert.equal(nightsLabel(['2026-12-31', '2027-01-01'], '2026-12-30'), 'tomorrow & Fri 1 Jan');
  assert.equal(nightsLabel([], '2026-12-07'), '');
});

test('only short shelf life items from planned meals get a night', () => {
  assert.equal(forNight({ name: 'baby spinach', recipe_ids: ['a'] }, plan, '2026-12-07'), 'For Thu 10 Dec');
  assert.equal(forNight({ name: 'rice', recipe_ids: ['a'] }, plan, '2026-12-07'), '');
  assert.equal(forNight({ name: 'beef mince', recipe_ids: [] }, plan, '2026-12-07'), '');
  assert.equal(forNight({ name: 'beef mince', recipe_ids: ['c'] }, plan, '2026-12-07'), '');
});
