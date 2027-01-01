// Shopping list data: a saved copy for offline use, plus the changes still waiting to reach the server.
import { supabase, savedSession } from './supabase.js';
import { read, write, forget, COPIES } from './saved.js';
import { makeQueue, withChanges } from './queue.js';
import { retrySoon } from './wake.js';

const QUEUE = 'wfd-shopping-queue';
let unsaved = null; // the queue, only if the phone's storage won't take it
const watchers = new Set();
let fetching = 0;
let sentMeanwhile = []; // confirmed while a fetch was under way, which may not include them

const queue = makeQueue({
  load: () => unsaved || read(QUEUE, []),
  save: (ops) => {
    if (write(QUEUE, ops)) { unsaved = null; return; }
    forget(COPIES.recipes, COPIES.weeks); // full: make room, these can be fetched again
    unsaved = write(QUEUE, ops) ? null : ops;
  },
  send,
  user: () => savedSession()?.user.id || null,
  canSend: () => navigator.onLine && !!savedSession(),
  onSent: (op) => { if (fetching) sentMeanwhile.push(op); },
  onStuck: retrySoon,
  onChange: () => watchers.forEach((fn) => fn(queue.counts()))
});

export const { flush, counts, dropRefused } = queue;
export const pendingCount = () => queue.counts().total;
export function watchQueue(fn) { watchers.add(fn); return () => { watchers.delete(fn); }; }
export { withChanges };

async function send(op) {
  // A repeated add (the first answer got lost) must not undo what has happened to the item since.
  if (op.type === 'add') return supabase.from('shopping_items').upsert(op.row, { ignoreDuplicates: true });
  if (op.type === 'update') return supabase.from('shopping_items').update(op.fields).eq('id', op.id);
  if (op.type === 'delete') return supabase.from('shopping_items').delete().eq('id', op.id);
  if (op.type === 'section' || op.type === 'memory') return supabase.from('item_sections').upsert(memoryRow(op));
  return { error: null };
}
function memoryRow(op) {
  const row = { household_id: op.household_id, name: op.name, section: op.section };
  if (op.organic !== undefined) row.organic = op.organic;
  if (op.buy_note !== undefined) row.buy_note = op.buy_note;
  return row;
}

// Make changes: kept on the phone straight away, then sent. Resolves to false if they have to wait.
export function save(...ops) {
  write(COPIES.items, withChanges(read(COPIES.items, []), ops));
  queue.add(ops);
  return flush();
}

export const cachedItems = (householdId) => read(COPIES.items, []).filter((i) => i.household_id === householdId);

export async function fetchItems(householdId) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  if (!fetching) sentMeanwhile = [];
  const from = sentMeanwhile.length;
  fetching++;
  try {
    const { data, error } = await supabase
      .from('shopping_items')
      .select('*')
      .eq('household_id', householdId)
      .or(`archived_at.is.null,archived_at.gte.${since}`)
      .order('created_at');
    if (error) throw error;
    const ops = [...sentMeanwhile.slice(from), ...queue.pending()];
    const items = withChanges(data, ops).filter((i) => i.household_id === householdId);
    write(COPIES.items, items);
    return items;
  } finally { fetching--; }
}

// The household's remembered choices per item name. Null if they've never been loaded on this phone.
export const cachedSections = (householdId) => { const c = read(COPIES.sections); return c?.household_id === householdId ? withMemory(c.map, householdId) : null; };
export async function fetchSections(householdId) {
  const { data, error } = await supabase.from('item_sections').select('name, section, organic, buy_note').eq('household_id', householdId);
  if (error) throw error;
  const map = Object.fromEntries(data.map((r) => [r.name, { section: r.section, organic: r.organic, buy_note: r.buy_note }]));
  write(COPIES.sections, { household_id: householdId, map });
  return withMemory(map, householdId);
}
function withMemory(map, householdId) {
  const out = { ...map };
  for (const op of queue.pending()) {
    if ((op.type !== 'memory' && op.type !== 'section') || op.household_id !== householdId) continue;
    const { household_id, name, ...choice } = memoryRow(op);
    out[name] = { ...out[name], ...choice };
  }
  return out;
}

// Cooked nights for the next fortnight, so fresh items can show which night they're for. Cached per household for offline use.
export const cachedNights = (householdId) => { const c = read(COPIES.nights); return c?.household_id === householdId ? c.rows : []; };
export async function fetchNights(householdId, fromIso, toIso) {
  const { data, error } = await supabase.from('meal_plan').select('date, kind, recipe_id')
    .eq('household_id', householdId).eq('kind', 'cook').gte('date', fromIso).lte('date', toIso);
  if (error) throw error;
  write(COPIES.nights, { household_id: householdId, rows: data });
  return data;
}
