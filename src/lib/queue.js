// Shopping list changes waiting to reach the server. Each one stays here until the server confirms it,
// and they go one at a time, in the order they were made.

// Changes to the same thing must stay in order; changes to different things don't depend on each other.
export const keyOf = (op) => op.id || op.row?.id || `memory:${op.household_id}:${op.name}`;

// Not a "no" from the server: no answer, a server error, too busy, or the sign-in needs renewing.
export const isTemporary = (status) => !status || status >= 500 || [401, 408, 425, 429].includes(status);

// The list as it will be once these changes are saved.
export function withChanges(items, ops) {
  let out = items;
  for (const op of ops) {
    if (op.type === 'add') { if (!out.some((x) => x.id === op.row.id)) out = [...out, op.row]; }
    else if (op.type === 'update') out = out.map((x) => (x.id === op.id ? { ...x, ...op.fields } : x));
    else if (op.type === 'delete') out = out.filter((x) => x.id !== op.id);
  }
  return out;
}

/**
 * load/save: where the queue is kept. send(op) → { error, status }. user(): who is signed in.
 * onSent(op): confirmed by the server. onStuck(): something is still waiting. onChange(): the counts changed.
 */
export function makeQueue({ load, save, send, user = () => null, canSend = () => true, onSent = () => {}, onStuck = () => {}, onChange = () => {} }) {
  let running = null;
  const all = () => {
    const ops = load();
    if (ops.every((op) => op.qid)) return ops;
    const named = ops.map((op) => (op.qid ? op : { ...op, qid: crypto.randomUUID() })); // queued by an older version
    save(named);
    return named;
  };
  // Only this person's changes: someone else may have signed in on the phone since.
  const mine = () => { const me = user(); return all().filter((op) => !op.user || op.user === me); };
  const change = (fn) => { save(fn(all())); onChange(); };

  function add(ops) {
    const me = user();
    change((q) => [...q, ...ops.map((op) => ({ ...op, qid: crypto.randomUUID(), ...(me ? { user: me } : {}) }))]);
  }

  async function sendAll() {
    await null; // so `running` is set before this can finish
    const tried = new Set();
    const held = new Set(); // things with a refused change: later changes to them wait behind it
    let ok = true;
    while (canSend()) {
      const op = mine().find((o) => !tried.has(o.qid));
      if (!op) break;
      tried.add(op.qid);
      if (held.has(keyOf(op))) continue;
      let res;
      try { res = await send(op); } catch (error) { res = { error, status: 0 }; }
      if (!res.error) {
        onSent(op);
        change((q) => q.filter((o) => o.qid !== op.qid));
      } else if (isTemporary(res.status)) { ok = false; break; } else {
        held.add(keyOf(op));
        change((q) => q.map((o) => (o.qid === op.qid ? { ...o, refused: res.error.message || 'Not saved' } : o)));
      }
    }
    running = null;
    if (!canSend() && mine().length) ok = false;
    if (!ok) onStuck();
    return ok;
  }
  // Resolves to false if something still has to wait for the server. Refused changes don't count.
  const flush = () => (running ||= sendAll());

  // Give up on refused changes, and the ones waiting behind them.
  function dropRefused() {
    const ops = mine();
    const keys = new Set(ops.filter((o) => o.refused).map(keyOf));
    const gone = new Set(ops.filter((o) => keys.has(keyOf(o))).map((o) => o.qid));
    change((q) => q.filter((o) => !gone.has(o.qid)));
  }
  const counts = () => { const ops = mine(); const refused = ops.filter((o) => o.refused).length; return { total: ops.length, refused, waiting: ops.length - refused }; };

  return { add, flush, pending: mine, counts, dropRefused };
}
