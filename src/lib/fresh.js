// Short shelf life items on the shopping list show which night they're for, so the shopper can check
// best before dates. Plain word rules, no AI.
import { guessSection, pattern } from './sections.js';

// Fresh produce and fridge items that only keep a few days. Meat and seafood always count.
const SHORT_LIFE = ['spinach', 'rocket', 'lettuce', 'salad', 'mixed leaves', 'kale', 'chard', 'silverbeet', 'bok choy', 'pak choy',
  'watercress', 'herb', 'basil', 'coriander', 'parsley', 'mint', 'dill', 'chive', 'mushroom', 'berries', 'strawberr*', 'blueberr*',
  'raspberr*', 'blackberr*', 'sprouts', 'bean sprout', 'asparagus', 'green bean', 'snow pea', 'sugar snap', 'broccolini', 'broccoli',
  'spring onion', 'green onion', 'avocado', 'cream', 'ricotta', 'mascarpone', 'bocconcini', 'burrata', 'fresh mozzarella', 'buttermilk',
  'fresh pasta', 'ham'].map(pattern);
const KEEPS = ['cream cheese', 'sour cream', 'ice cream', 'coconut cream', 'salad dressing'].map(pattern);
const FRESH_SECTIONS = new Set(['fruit_veg', 'fridge']);

export function isShortLife(name) {
  const n = (name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').trim();
  if (!n) return false;
  const section = guessSection(n);
  if (section === 'meat_seafood') return true;
  if (!FRESH_SECTIONS.has(section) || KEEPS.some((re) => re.test(n))) return false;
  return SHORT_LIFE.some((re) => re.test(n));
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/** Nights (ISO dates, earliest first) the item's recipes are cooked, from today on. The first planned night per recipe. */
export function nightsFor(recipeIds, plan, today) {
  const out = new Set();
  for (const id of recipeIds || []) {
    const night = (plan || []).filter((p) => p.kind === 'cook' && p.recipe_id === id && p.date >= today).map((p) => p.date).sort()[0];
    if (night) out.add(night);
  }
  return [...out].sort();
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'tonight', 'tomorrow', 'Thu 10 Dec', 'Tue 8 & Sat 12 Dec', 'Tue 29 Dec & Sat 2 Jan'. */
export function nightsLabel(dates, today) {
  if (!dates?.length) return '';
  const t = parse(today);
  const tomorrow = iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
  const parts = dates.map((s, i) => {
    if (s === today) return 'tonight';
    if (s === tomorrow) return 'tomorrow';
    const d = parse(s);
    const next = dates[i + 1] && ![today, tomorrow].includes(dates[i + 1]) ? parse(dates[i + 1]) : null;
    return `${DAY[d.getDay()]} ${d.getDate()}${next && next.getMonth() === d.getMonth() ? '' : ` ${MON[d.getMonth()]}`}`;
  });
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} & ${parts.at(-1)}`;
}

/** What the shopping list shows under a short shelf life item, e.g. 'For Thu 10 Dec'. Empty when it doesn't apply. */
export function forNight(item, plan, today) {
  if (!isShortLife(item.name)) return '';
  const label = nightsLabel(nightsFor(item.recipe_ids, plan, today), today);
  return label ? `For ${label}` : '';
}
