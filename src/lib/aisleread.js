// Turning the text read from a photo of a shop's aisle sign into an aisle guide. Plain rules, no AI.
// Signs list "Heading  aisle" pairs, often in two columns, so one line can hold two pairs:
// "B Baby 8 Dog food 11". Index letters (A, B, C…) are dropped; misread numbers are left blank
// for the person to fill in on the review list.
import { SIGN_HEADINGS } from './aisles.js';

const norm = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
const KNOWN = new Map(SIGN_HEADINGS.map((h) => [norm(h), h]));

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// The app's own spelling of a heading it knows ("Hosiery, Underwear & So" → "Hosiery, Underwear & Socks"), or null.
export function knownHeading(text) {
  const n = norm(text);
  if (n.length < 3) return null;
  if (KNOWN.has(n)) return KNOWN.get(n);
  let best = null;
  let bestD = 99;
  for (const [k, h] of KNOWN) {
    const d = k.startsWith(n) && n.length >= 8 ? 0 : distance(n, k);
    if (d < bestD) { best = h; bestD = d; }
  }
  return bestD <= Math.max(1, Math.floor(n.length / 6)) ? best : null;
}

const NUMBER = /^(\d{1,2}|front)$/i;
const WORD = /^[A-Za-z][A-Za-z'’.,]*[A-Za-z.,]?$/;

// Tidy one token: strip stray punctuation the reader adds ("Honey ." → "Honey").
const tidy = (t) => (t === '-' ? t : t.replace(/^[^\w&-]+|[^\w&]+$/g, ''));

// One line of sign text → [{ heading, aisle }]. aisle is null when the number didn't read cleanly.
export function parseSignLine(line) {
  const tokens = (line || '').replace(/[‘’]/g, "'").split(/\s+/).map(tidy).filter(Boolean);
  const out = [];
  let words = [];
  let unsure = false;
  const emit = (aisle) => {
    while (words.length && /^[-&,]$/.test(words[words.length - 1])) words.pop();
    if (words.length) out.push({ heading: words.join(' ').replace(/\s+,/g, ','), aisle });
    words = [];
    unsure = false;
  };
  for (const t of tokens) {
    if (NUMBER.test(t) && words.length) { emit(t.toLowerCase().replace(/^0(\d)$/, '$1')); continue; }
    if (t === '&' || t === '-') { if (words.length) words.push(t); continue; }
    const isWord = WORD.test(t) && /[a-z]/i.test(t);
    // Index letters ("A", "LL"), and capitals-only bits that aren't words, before a heading starts.
    if (!words.length && (!isWord || /^[A-Z]{1,2}$/.test(t))) continue;
    if (!isWord || (t.length <= 2 && /^[a-z]{1,2}$/i.test(t) && !/^(up|of|in)$/i.test(t))) {
      // A misread number ("i", "yi", "=") or noise: the heading ends here, aisle unknown, unless a number follows.
      if (words.length) unsure = true;
      continue;
    }
    if (unsure) emit(null);
    words.push(t);
  }
  if (words.length) emit(null);
  return out;
}

// All lines → a tidy list. Headings the app knows get its spelling; unknown headings are kept only when
// they came with an aisle and look like a heading (short, no question marks or web addresses).
export function parseSign(lines) {
  const found = new Map();
  for (const line of lines) {
    const pairs = parseSignLine(line).map((p) => ({ ...p, known: knownHeading(p.heading) }));
    // A line with no heading the app knows is usually noise (the shop's logo, a price tag in the background).
    const lineOk = pairs.some((p) => p.known);
    for (const { heading, aisle, known } of pairs) {
      if (!known) {
        const n = heading.split(' ').length;
        if (!lineOk || !aisle || n > 4 || /[?@/]|\.(com|au)/i.test(heading) || heading.replace(/[^a-z]/gi, '').length < 4) continue;
      }
      const name = known || heading;
      const exact = !known || norm(heading) === norm(known);
      const prev = found.get(name.toLowerCase());
      // Keep the clearest reading: one with an aisle beats one without; an exact spelling beats a near one.
      if (!prev || (!prev.aisle && aisle) || (aisle && !prev.exact && exact)) found.set(name.toLowerCase(), { heading: name, aisle, known: !!known, exact });
    }
  }
  return [...found.values()];
}

// Headings that lead an aisle's short name, most telling first.
const LEADS = ['Magazines', 'Eggs', 'Bread', 'Cereal', 'Spreads', 'Health foods', 'Biscuits - Sweet', 'Tea', 'Coffee', 'Chips',
  'Chocolate', 'Snacks', 'Drinks', 'Soft drinks', 'Fruit juice', 'Pasta', 'Rice', 'Asian', 'Mexican', 'Indian', 'Baking', 'Sauces & Condiments',
  'Oils', 'Herbs & Spices', 'Canned veg', 'Baby', 'Homewares', 'Party', 'Health & Beauty', 'Cleaning', 'Laundry',
  'Pet needs', 'Dog food', 'Cat food', 'Toilet paper', 'Paper towels', 'Foil & Wrap', 'Electrical', 'Frozen', 'Dairy'];
const SHORT = { 'Biscuits - Sweet': 'Biscuits', 'Sauces & Condiments': 'Sauces', 'Herbs & Spices': 'Spices', 'Soft drinks': 'Drinks',
  'Fruit juice': 'Juice', 'Pet needs': 'Pet food', 'Dog food': 'Pet food', 'Cat food': 'Pet food',
  'Foil & Wrap': 'Foil', 'Health & Beauty': 'Health & beauty', 'Canned veg': 'Tins' };

// A short name for each aisle from its headings: "Pasta, rice & Asian".
export function suggestNames(items) {
  const byAisle = {};
  for (const [heading, aisle] of Object.entries(items)) (byAisle[aisle] ||= []).push(heading);
  const names = {};
  for (const [aisle, headings] of Object.entries(byAisle)) {
    const rank = (h) => { const i = LEADS.indexOf(h); return i < 0 ? 999 : i; };
    const picked = [];
    const leads = headings.filter((h) => rank(h) < 999);
    for (const h of (leads.length ? leads : headings).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
      const word = SHORT[h] || h;
      if (!picked.includes(word)) picked.push(word);
      if (picked.length === 3) break;
    }
    const parts = picked.map((w, i) => (i === 0 ? w : w.charAt(0).toLowerCase() + w.slice(1)).replace(/\b(asian|mexican|indian)\b/g, (m) => m[0].toUpperCase() + m.slice(1)));
    names[aisle] = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} & ${parts[parts.length - 1]}` : parts[0] || '';
  }
  return names;
}

export const validAisle = (a) => /^(front|\d{1,2})$/.test(String(a ?? '').trim().toLowerCase());
