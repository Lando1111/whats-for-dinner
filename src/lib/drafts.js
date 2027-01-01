// Unfinished work kept on this phone: a recipe being typed, ticks on Build list. Each belongs to one
// person in one household, and old ones are dropped.
import { read, write } from './saved.js';

const KEY = 'wfd-drafts';
const DAY = 86400000;
const KEEP = 30 * DAY;

export const draftName = (userId, householdId, what) => `${userId}|${householdId}|${what}`;

export function readDraft(name, days = 30) {
  const d = read(KEY, {})[name];
  return d && Date.now() - d.at < days * DAY ? d.value : null;
}
export function saveDraft(name, value) {
  const now = Date.now();
  const kept = Object.entries(read(KEY, {})).filter(([k, d]) => k !== name && now - d.at < KEEP);
  return write(KEY, Object.fromEntries([...kept, [name, { at: now, value }]]));
}
export function clearDraft(name) {
  const all = read(KEY, {});
  if (!(name in all)) return;
  delete all[name];
  write(KEY, all);
}
