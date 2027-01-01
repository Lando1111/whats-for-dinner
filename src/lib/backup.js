// "Save a copy": everything the household has typed in, as one file on the phone. Photos aren't included.
import { supabase } from './supabase.js';
import { isoDate } from './data.js';

const PAGE = 1000; // the most rows the database returns at once

// What goes in the file, and the order to read each table in (so pages don't overlap).
export const TABLES = [
  ['recipes', 'id', '*, ingredients(position, quantity, unit, name, note, garnish)'],
  ['meal_plan', 'id', '*'],
  ['week_extras', 'id', '*'],
  ['shopping_items', 'id', '*'],
  ['item_sections', 'name', '*'],
  ['ingredient_densities', 'name', '*']
];

// Read a whole table, page by page. fetchPage(from, to) → rows.
export async function readAll(fetchPage, size = PAGE) {
  const rows = [];
  for (let from = 0; ; from += size) {
    const page = await fetchPage(from, from + size - 1);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

export const backupName = (d = new Date()) => `whats-for-dinner-backup-${isoDate(d)}.json`;

export async function makeBackup(household) {
  const copy = { app: "What's for Dinner?", format: 1, saved_at: new Date().toISOString(), household: { name: household.name, settings: household.settings } };
  for (const [table, order, columns] of TABLES) {
    const rows = await readAll(async (from, to) => {
      const { data, error } = await supabase.from(table).select(columns).eq('household_id', household.id).order(order).range(from, to);
      if (error) throw error;
      return data;
    });
    copy[table] = rows.map(({ created_by, ...row }) => row); // who added it isn't needed
  }
  return copy;
}

export async function saveBackup(household) {
  const copy = await makeBackup(household);
  const url = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = backupName();
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return copy.recipes.length;
}
