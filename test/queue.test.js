// Shopping changes made without reception: kept until the server confirms them, sent in order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeQueue, withChanges, isTemporary } from '../src/lib/queue.js';

const up = (id, fields = { archived_at: 'now' }) => ({ type: 'update', id, fields });
function setup({ answer = () => ({ error: null, status: 204 }), stored = [], user = 'me' } = {}) {
  const s = { stored, sent: [], online: true, user, answer, stuck: 0 };
  s.q = makeQueue({
    load: () => s.stored, save: (ops) => { s.stored = JSON.parse(JSON.stringify(ops)); },
    send: async (op) => { await null; s.sent.push(op.id || op.row?.id || op.name); return s.answer(op); },
    user: () => s.user, canSend: () => s.online, onStuck: () => { s.stuck++; }
  });
  return s;
}
const no = (status) => ({ error: { message: 'no' }, status });

test('a server error or no answer keeps every change, in order, and stops there', async () => {
  for (const status of [0, 500, 503, 401, 429]) {
    const s = setup({ answer: (op) => (op.id === 'b' ? no(status) : { error: null }) });
    s.q.add([up('a'), up('b'), up('c')]);
    assert.equal(await s.q.flush(), false);
    assert.deepEqual(s.sent, ['a', 'b'], String(status));
    assert.deepEqual(s.stored.map((o) => o.id), ['b', 'c']);
    assert.equal(s.stuck, 1);
    s.answer = () => ({ error: null });
    assert.equal(await s.q.flush(), true);
    assert.deepEqual(s.sent, ['a', 'b', 'b', 'c']);
    assert.equal(s.stored.length, 0);
  }
});

test('a send that throws is kept too', async () => {
  const s = setup({ answer: () => { throw new TypeError('Failed to fetch'); } });
  s.q.add([up('a')]);
  assert.equal(await s.q.flush(), false);
  assert.equal(s.stored.length, 1);
});

test('closing the app halfway leaves only what was not confirmed', async () => {
  const s = setup({ answer: (op) => (op.id === 'b' ? new Promise(() => {}) : { error: null }) });
  s.q.add([up('a'), up('b')]);
  s.q.flush();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(s.stored.map((o) => o.id), ['b']);
});

test('changes made while sending go in the same run, each once', async () => {
  const s = setup();
  s.q.add([up('a')]);
  const first = s.q.flush();
  s.q.add([up('b')]);
  assert.equal(s.q.flush(), first);
  await first;
  s.q.add([up('c')]);
  await s.q.flush();
  assert.deepEqual(s.sent, ['a', 'b', 'c']);
  assert.equal(s.stored.length, 0);
});

test('a refused change is kept and holds back later changes to that item only', async () => {
  const s = setup({ answer: (op) => (op.type === 'add' ? no(403) : { error: null }) });
  s.q.add([{ type: 'add', row: { id: 'a' } }, up('a'), up('b')]);
  assert.equal(await s.q.flush(), true);
  assert.deepEqual(s.sent, ['a', 'b']);
  assert.deepEqual(s.q.counts(), { total: 2, refused: 1, waiting: 1 });
  s.q.dropRefused();
  assert.equal(s.stored.length, 0);
});

test('nothing is sent offline, or as someone else', async () => {
  const s = setup();
  s.online = false;
  s.q.add([up('a')]);
  assert.equal(await s.q.flush(), false);
  s.online = true; s.user = 'other';
  assert.equal(await s.q.flush(), true);
  assert.deepEqual(s.sent, []);
  assert.equal(s.q.counts().total, 0);
  s.user = 'me';
  await s.q.flush();
  assert.deepEqual(s.sent, ['a']);
});

test('changes queued by the previous version are still sent', async () => {
  const s = setup({ stored: [up('a'), up('b')] });
  await s.q.flush();
  assert.deepEqual(s.sent, ['a', 'b']);
  assert.equal(s.stored.length, 0);
});

test('waiting changes stay on screen over a fresh copy of the list', () => {
  const list = [{ id: 'a', name: 'milk', archived_at: null }, { id: 'b', name: 'eggs' }];
  const ops = [up('a', { archived_at: 'now' }), { type: 'delete', id: 'b' }, { type: 'add', row: { id: 'c', name: 'bread' } }, up('c', { name: 'rolls' })];
  assert.deepEqual(withChanges(list, ops), [{ id: 'a', name: 'milk', archived_at: 'now' }, { id: 'c', name: 'rolls' }]);
  // An add that did arrive must not undo what the other phone has done to the item since.
  assert.deepEqual(withChanges([{ id: 'c', name: 'bread', archived_at: 'x' }], [{ type: 'add', row: { id: 'c', name: 'bread', archived_at: null } }]), [{ id: 'c', name: 'bread', archived_at: 'x' }]);
});

test('which answers mean try again later', () => {
  assert.deepEqual([undefined, 0, 401, 408, 429, 500, 503].map(isTemporary), Array(7).fill(true));
  assert.deepEqual([400, 403, 404, 409, 422].map(isTemporary), Array(5).fill(false));
});
