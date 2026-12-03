// Can a night be moved (or swapped) to another date? Pure, so it can be tested.
// plan: the week's meal_plan rows. Returns { ok, swap } or { ok: false, why } (why is shown to the person;
// a quiet refusal, like dropping a night back where it was, has no why).
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DAY[new Date(y, m - 1, d).getDay()]; };

export function checkMove(plan, from, to, today) {
  if (!from || !to || from === to) return { ok: false };
  const a = plan.find((p) => p.date === from);
  if (!a) return { ok: false };
  if (from < today || to < today) return { ok: false, why: "Past nights can't be moved." };
  const b = plan.find((p) => p.date === to);
  if (b?.locked) return { ok: false, why: `${dayName(to)} is locked. Unlock it first.` };
  // Leftovers must still come after the meal they're from.
  const dateOf = (p) => (p.id === a.id ? to : b && p.id === b.id ? from : p.date);
  const byId = Object.fromEntries(plan.map((p) => [p.id, p]));
  for (const p of plan) {
    const src = p.kind === 'leftovers' && byId[p.leftovers_from_id];
    if (src && dateOf(p) <= dateOf(src)) return { ok: false, why: 'That would put leftovers before the meal they come from.' };
  }
  return { ok: true, swap: !!b };
}

export { dayName };
