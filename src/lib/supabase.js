import { createClient } from '@supabase/supabase-js';
import { read } from './saved.js';

// Public values: safe to ship in the app. Data is protected by Row Level Security.
const SUPABASE_URL = 'https://tfhwvccqmwtbrhqqfcdn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TZH41kWfkyiUkPkrFUviwA_Ba1VYOqS';

const SESSION = 'sb-tfhwvccqmwtbrhqqfcdn-auth-token';

// The sign-in saved on this phone, even if it can't be renewed right now (no reception).
// Supabase removes it only when the person signs out or the server says it's no longer valid.
export const savedSession = () => { const s = read(SESSION); return s?.user?.id ? s : null; };

// How many requests that may change something are still waiting for an answer.
let changing = 0;
export const writing = () => changing > 0;
async function countedFetch(input, init = {}) {
  if (/^(get|head)$/i.test(init.method || 'GET')) return guardedFetch(input, init);
  changing++;
  try { return await guardedFetch(input, init); } finally { changing--; }
}

async function guardedFetch(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url || String(input);
  const data = url.includes('/rest/v1/');
  const renew = url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token');
  // While the sign-in can't be renewed, Supabase asks as a stranger: every list comes back empty and
  // every change "works" on nothing. Treat that as no reception instead.
  if (data && new Headers(init.headers).get('Authorization') === `Bearer ${SUPABASE_KEY}`) throw new TypeError('Failed to fetch');
  // A request stuck on a weak signal gives up, so the next try can start.
  if ((data || renew) && !init.signal && AbortSignal.timeout) init = { ...init, signal: AbortSignal.timeout(30000) };
  const res = await fetch(input, init);
  // A server problem while renewing isn't a sign-out: report it as one Supabase tries again.
  if (renew && (res.status >= 500 || res.status === 429 || res.status === 408)) return new Response('{}', { status: 503 });
  return res;
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: countedFetch },
  auth: { storageKey: SESSION, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
});

// After a failed renewal Supabase waits a minute before trying again. When reception returns, don't wait.
export function renewNow() { supabase.auth.lastRefreshFailure = null; }

export const APP_URL = typeof location === "undefined" ? "" : `${location.origin}${import.meta.env.BASE_URL}`;

// Turns a Supabase/Postgres error into a sentence a person can act on.
export function friendly(error) {
  if (!error) return '';
  const msg = error.message || String(error);
  if (/rate limit/i.test(msg)) return 'Too many emails sent. Wait a few minutes and try again.';
  if (/invite link/i.test(msg)) return 'This invite link has expired or has already been used. Ask for a new one.';
  if (/expired|invalid.*(otp|token)/i.test(msg)) return 'That code has expired or is wrong. Send a new one.';
  if (/Failed to fetch|NetworkError|TimeoutError|AbortError|timed out/i.test(msg)) return "You're offline. Try again when you have reception.";
  return msg;
}
