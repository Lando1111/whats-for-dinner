// Which week is on screen: its dates in words, and remembering it while you look at a recipe or Build list.
import { isoDate, fromIso } from './data.js';
import { mondayOf } from './plan.js';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KEY = 'wfd-week';

// Whole weeks from this week to the one with that date. Rounded, because daylight saving makes some days 23 or 25 hours.
export const weeksFromNow = (date, now = new Date()) => Math.round((mondayOf(date) - mondayOf(now)) / (7 * 86400000));

export function weekName(offset) {
  return offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : `${Math.abs(offset)} weeks ${offset > 0 ? 'ahead' : 'ago'}`;
}
// 'Mon 28 Dec – Sun 3 Jan'
export function weekRange(first, last) {
  const a = fromIso(first), b = fromIso(last);
  return `${DAY[a.getDay()]} ${a.getDate()}${a.getMonth() !== b.getMonth() ? ` ${MON[a.getMonth()]}` : ''} – ${DAY[b.getDay()]} ${b.getDate()} ${MON[b.getMonth()]}`;
}

// Kept until the app is closed or the day changes; a new day starts at this week.
export function rememberWeek(date, now = new Date()) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ monday: isoDate(mondayOf(date)), day: isoDate(now) })); } catch { /* private mode */ }
}
export function rememberedOffset(now = new Date()) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    return kept?.day === isoDate(now) ? weeksFromNow(fromIso(kept.monday), now) : 0;
  } catch { return 0; }
}
