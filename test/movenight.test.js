import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMove } from '../src/lib/movenight.js';

// Mon 30 Nov – Sun 6 Dec 2026; "today" is Tuesday.
const plan = [
  { id: 'mon', date: '2026-11-30', kind: 'cook', recipe_id: 'tacos' },
  { id: 'tue', date: '2026-12-01', kind: 'cook', recipe_id: 'soup', makes_leftovers: true },
  { id: 'wed', date: '2026-12-02', kind: 'leftovers', recipe_id: 'soup', leftovers_from_id: 'tue' },
  { id: 'thu', date: '2026-12-03', kind: 'cook', recipe_id: 'pasta' },
  { id: 'fri', date: '2026-12-04', kind: 'cook', recipe_id: 'pizza', locked: true },
  { id: 'sat', date: '2026-12-05', kind: 'out' }
];
const today = '2026-12-01';

test('move to an empty night, or swap with a planned one', () => {
  assert.deepEqual(checkMove(plan, '2026-12-03', '2026-12-06', today), { ok: true, swap: false });
  assert.deepEqual(checkMove(plan, '2026-12-03', '2026-12-05', today), { ok: true, swap: true });
});

test('quiet no-ops', () => {
  assert.deepEqual(checkMove(plan, '2026-12-03', '2026-12-03', today), { ok: false });
  assert.deepEqual(checkMove(plan, '2026-12-06', '2026-12-03', today), { ok: false }); // nothing planned there
});

test('refusals explain why', () => {
  assert.match(checkMove(plan, '2026-11-30', '2026-12-06', today).why, /Past nights/);
  assert.match(checkMove(plan, '2026-12-03', '2026-11-30', today).why, /Past nights/);
  assert.match(checkMove(plan, '2026-12-03', '2026-12-04', today).why, /Friday is locked/);
  assert.match(checkMove(plan, '2026-12-01', '2026-12-03', today).why, /leftovers before/); // soup after its leftovers
  assert.match(checkMove(plan, '2026-12-02', '2026-12-01', today).why, /leftovers before/); // swapping leftovers with their meal
});

test('a locked night can itself be moved; leftovers can move later', () => {
  assert.deepEqual(checkMove(plan, '2026-12-04', '2026-12-06', today), { ok: true, swap: false });
  assert.deepEqual(checkMove(plan, '2026-12-02', '2026-12-06', today), { ok: true, swap: false });
});
