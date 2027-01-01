// Belonging to more than one household (e.g. shopper for family, owner of your own).
// The open household is user_prefs.active_household_id; the database's security rules follow it.
import { supabase } from './supabase.js';
import { pendingCount, flush } from './shopping.js';
import { read, write, forget, COPIES } from './saved.js';

export const ROLE_LABEL = { owner: 'Owner', full: 'Full access', shopping: 'Shopping only' };

// The households as last seen on this phone, for opening the app without reception.
export function savedMemberships(userId) {
  const c = read(COPIES.members);
  return c?.user_id === userId ? { list: c.list, open: c.list.find((m) => m.household_id === c.open_id) || null } : null;
}

// All the person's households (oldest first) and which one is open.
export async function loadMemberships(userId) {
  const [{ data, error }, { data: pref, error: prefError }] = await Promise.all([
    supabase.from('household_members')
      .select('household_id, role, display_name, joined_at, households(id, name, settings, created_at)')
      .eq('user_id', userId)
      .order('joined_at'),
    supabase.from('user_prefs').select('active_household_id').eq('user_id', userId).maybeSingle()
  ]);
  if (error || prefError) throw error || prefError;
  const list = (data || []).filter((m) => m.households);
  const open = list.find((m) => m.household_id === pref?.active_household_id) || list[0] || null;
  if (open) write(COPIES.members, { user_id: userId, list, open_id: open.household_id }); else forget(COPIES.members);
  return { list, open };
}

// Open another household: save the choice, clear the previous household's local copies, start fresh.
export async function switchHousehold(userId, householdId) {
  await sendChangesFirst();
  const { error } = await supabase.from('user_prefs')
    .upsert({ user_id: userId, active_household_id: householdId, updated_at: new Date().toISOString() });
  if (error) throw error;
  reopen();
}

// Start your own household (keeps your other memberships) and open it.
export async function startHousehold(name, displayName) {
  await sendChangesFirst();
  const { error } = await supabase.rpc('create_household', { p_name: name.trim(), p_display_name: (displayName || '').trim() });
  if (error) throw error;
  reopen();
}

// Join another household from an invite link and open it.
export async function joinHousehold(token, displayName) {
  await sendChangesFirst();
  const { error } = await supabase.rpc('accept_invite', { p_token: token, p_display_name: (displayName || '').trim() });
  if (error) throw error;
  reopen();
}

// The server only accepts changes for the open household, so waiting ones must go before another is opened.
export async function sendChangesFirst() {
  if (pendingCount()) await flush();
  if (pendingCount()) throw new Error('Some shopping list changes are still waiting to sync. Open Shopping when you have reception, then try again.');
}

export function reopen() {
  forget(...Object.values(COPIES));
  location.hash = '#/week';
  location.reload();
}
