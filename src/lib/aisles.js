// Aisle numbers for the household's own shop. The household's aisle guide (households.settings.aisle_guide)
// copies the sign at their shop: { items: { 'Pasta': '6', … }, names: { '6': 'Pasta, rice & Asian', … } }.
// Built-in words below say which sign heading an item comes under (plain rules, no AI); the guide says
// which aisle that heading is in. Fresh areas (fruit and veg, meat, deli, fridge, frozen, liquor, bakery)
// keep their sections, except the few sign headings that pull an item out of them (eggs, bread, long life milk).
import { SECTIONS, guessSection, pattern } from './sections.js';

// Sign heading → words in an item's name. Longer phrases are checked first, so "egg noodles" beats "egg".
export const SIGN_WORDS = {
  'Air freshener': ['air freshener'],
  Asian: ['soy sauce', 'fish sauce', 'oyster sauce', 'hoisin', 'sweet chilli sauce', 'coconut milk', 'coconut cream', 'rice paper',
    'rice wine', 'shaoxing', 'mirin', 'sesame oil', 'curry paste', 'laksa paste', 'kecap manis', 'sambal', 'gochujang', 'nori', 'miso',
    'tamari', 'coconut aminos', 'water chestnuts', 'bamboo shoots', 'sriracha', 'teriyaki'],
  Baby: ['nappies', 'nappy', 'baby wipes', 'baby formula', 'formula'],
  'Baby food': ['baby food'],
  'Baked beans': ['baked beans', 'spaghetti in tomato sauce'],
  Baking: ['baking powder', 'bicarb', 'baking soda', 'vanilla', 'essence', 'extract', 'food colouring', 'sprinkles', 'chocolate chips',
    'choc chips', 'cooking chocolate', 'desiccated coconut', 'shredded coconut', 'gelatine', 'custard powder', 'almond meal', 'cupcake cases', 'icing'],
  'Band aids': ['band aids', 'band-aids', 'bandaids', 'plasters'],
  Batteries: ['batteries'],
  'BBQ & Picnic': ['skewers', 'charcoal', 'firelighters'],
  'Bird seed': ['bird seed'],
  'Biscuits - Sweet': ['biscuits', 'cookies', 'tim tams', 'tim tam'],
  Bodywash: ['body wash', 'bodywash', 'soap'],
  Bread: ['bread', 'loaf', 'wraps', 'pita', 'crumpets', 'english muffins', 'bagels', 'sandwich'],
  Breadcrumbs: ['breadcrumbs', 'panko', 'crumbs', 'stuffing'],
  'Cake mix': ['cake mix', 'brownie mix', 'muffin mix'],
  'Canned fish': ['tuna', 'sardines', 'anchovies', 'canned fish', 'tinned fish', 'canned salmon', 'tinned salmon', 'red salmon', 'pink salmon'],
  'Canned fruit': ['canned fruit', 'tinned fruit', 'tinned peaches', 'canned peaches', 'tinned pineapple', 'canned pineapple', 'tinned pears',
    'canned pears', 'tinned apricots', 'fruit cups', 'pineapple pieces'],
  'Canned veg': ['diced tomatoes', 'crushed tomatoes', 'whole tomatoes', 'tinned tomatoes', 'canned tomatoes', 'chopped tomatoes',
    'tomato paste', 'chickpeas', 'kidney beans', 'black beans', 'cannellini', 'butter beans', 'four bean mix', 'lentils', 'corn kernels',
    'creamed corn', 'canned corn', 'tinned corn', 'canned beetroot', 'tinned beetroot', 'canned veg', 'tinned veg'],
  'Cat food': ['cat food', 'kitty litter', 'cat litter'],
  Cereal: ['cereal', 'weet-bix', 'weetbix', 'weet bix', 'cornflakes', 'corn flakes', 'muesli', 'granola', 'rice bubbles', 'coco pops'],
  'Chewing gum & Mints': ['chewing gum', 'gum', 'mints'],
  Chips: ['chips', 'corn chips', 'tortilla chips', 'potato chips', 'twisties', 'pringles'],
  Chocolate: ['chocolate', 'chocolates'],
  Cleaning: ['cleaner', 'spray and wipe', 'bleach', 'sponge', 'sponges', 'scourer', 'disinfectant', 'cleaning'],
  'Cocoa powder': ['cocoa', 'cocoa powder'],
  Coffee: ['coffee', 'coffee pods', 'coffee beans', 'milo'],
  Cordial: ['cordial'],
  'Corn starch': ['cornflour', 'cornstarch', 'corn starch'],
  Cosmetics: ['makeup', 'make up', 'mascara', 'lipstick'],
  Crackers: ['crackers', 'water crackers', 'jatz', 'corn thins'],
  Deodorant: ['deodorant'],
  Dishwashing: ['dishwashing liquid', 'dishwasher tablets', 'dishwasher', 'dish soap', 'dishwashing'],
  'Dried fruit & Nuts': ['dried fruit', 'sultanas', 'raisins', 'dates', 'dried apricots', 'dried cranberries', 'cranberries', 'prunes',
    'currants', 'pine nuts', 'slivered almonds', 'flaked almonds', 'walnuts', 'pecans', 'hazelnuts', 'pistachios', 'almonds'],
  Drinks: ['lemonade', 'tonic water', 'ginger beer', 'kombucha', 'coconut water'],
  Eggs: ['eggs', 'egg'],
  Electrical: ['extension cord', 'power board'],
  'Energy drinks': ['energy drink', 'energy drinks', 'red bull'],
  Flour: ['flour', 'plain flour', 'self-raising flour', 'self raising flour', 'bread flour', 'wholemeal flour'],
  'Fly spray': ['fly spray', 'insect spray', 'mortein'],
  'Foil & Wrap': ['foil', 'cling wrap', 'glad wrap', 'baking paper', 'zip lock bags', 'ziplock bags', 'sandwich bags', 'freezer bags'],
  'Fruit juice': ['juice', 'orange juice', 'apple juice'],
  'Garbage bags': ['bin bags', 'bin liners', 'garbage bags', 'rubbish bags'],
  Gloves: ['rubber gloves', 'gloves'],
  'Golden syrup': ['golden syrup'],
  'Gravy & Stock': ['stock', 'stock cubes', 'stock powder', 'broth', 'bouillon', 'gravy'],
  'Hair care': ['hairspray', 'hair gel', 'hair ties'],
  Handwash: ['hand wash', 'handwash'],
  'Health foods': ['chia seeds', 'flaxseed', 'linseed', 'psyllium', 'lsa', 'protein powder'],
  'Herbs & Spices': ['spices', 'spice', 'cumin', 'paprika', 'smoked paprika', 'cinnamon', 'nutmeg', 'turmeric', 'oregano', 'dried herbs',
    'mixed herbs', 'italian herbs', 'cloves', 'cardamom', 'coriander seeds', 'ground coriander', 'cayenne', 'allspice', 'chilli flakes',
    'chili flakes', 'chilli powder', 'chili powder', 'garlic powder', 'onion powder', 'curry powder', 'garam masala', 'bay leaves',
    'bay leaf', 'five spice', 'star anise', 'fennel seeds', 'mustard seeds', 'sesame seeds', 'seasoning', 'dried thyme', 'dried basil',
    'dried parsley', 'dried rosemary', 'ground ginger', 'ginger powder'],
  Homewares: ['tea towel', 'tea towels', 'homewares'],
  'Hosiery, Underwear & Socks': ['socks', 'stockings', 'underwear'],
  'Ice cream cones': ['ice cream cones', 'waffle cones'],
  Indian: ['tikka masala', 'butter chicken sauce', 'korma', 'pappadums', 'poppadoms', 'mango chutney', 'rogan josh'],
  Jam: ['jam', 'marmalade'],
  Jelly: ['jelly', 'jelly crystals'],
  Laundry: ['laundry', 'washing powder', 'laundry liquid', 'fabric softener', 'stain remover'],
  'Light bulbs': ['light bulbs', 'light bulb', 'light globe', 'light globes'],
  'Longlife milk': ['longlife milk', 'long life milk', 'uht milk'],
  Magazines: ['magazine', 'magazines'],
  'Maple syrup': ['maple syrup'],
  Mayonnaise: ['mayonnaise', 'mayo', 'aioli'],
  'Medicinal & Health': ['paracetamol', 'panadol', 'ibuprofen', 'nurofen', 'cold and flu', 'antihistamine', 'cough syrup', 'lozenges'],
  Mexican: ['taco', 'tacos', 'taco shells', 'taco seasoning', 'taco kit', 'burrito kit', 'tortillas', 'tortilla', 'salsa', 'refried beans',
    'jalapenos', 'jalapeños', 'enchilada', 'enchilada sauce', 'fajita'],
  'Mineral water': ['mineral water', 'sparkling water', 'soda water'],
  'Mouth wash': ['mouthwash', 'mouth wash'],
  'Muesli bars': ['muesli bars', 'muesli bar', 'snack bars', 'protein bars'],
  Napkins: ['napkins', 'serviettes'],
  Noodles: ['noodles', 'egg noodles', 'rice noodles', 'hokkien noodles', 'udon', 'soba', 'ramen', 'vermicelli'],
  'Noodles - Instant': ['instant noodles', '2 minute noodles', 'two minute noodles', 'mi goreng', 'cup noodles'],
  Nuts: ['nuts', 'mixed nuts', 'cashews', 'peanuts', 'salted nuts', 'beer nuts'],
  Oats: ['oats', 'rolled oats', 'quick oats', 'porridge'],
  Oils: ['oil', 'olive oil', 'vegetable oil', 'canola oil', 'sunflower oil', 'rice bran oil', 'cooking spray', 'cooking oil spray'],
  'Pancake mix': ['pancake mix', 'pancake shake'],
  'Paper plates': ['paper plates', 'paper cups', 'plastic cutlery'],
  'Paper towels': ['paper towel', 'paper towels'],
  Party: ['candles', 'balloons', 'party supplies'],
  Pasta: ['pasta', 'spaghetti', 'penne', 'fettuccine', 'fettucine', 'linguine', 'macaroni', 'lasagne sheets', 'lasagne', 'risoni', 'orzo',
    'fusilli', 'rigatoni', 'farfalle', 'pasta shells', 'spirals'],
  'Pasta sauces': ['pasta sauce', 'passata', 'bolognese sauce', 'napoletana', 'carbonara sauce', 'pizza sauce'],
  'Peanut butter': ['peanut butter', 'almond butter'],
  'Pest control': ['ant bait', 'mouse trap', 'cockroach bait', 'surface spray'],
  Pesto: ['pesto'],
  'Pet needs': ['pet food', 'dog treats', 'pet treats'],
  'Dog food': ['dog food'],
  'Pickled veg': ['pickles', 'gherkins', 'pickled onions', 'capers', 'pickled'],
  Polenta: ['polenta'],
  Popcorn: ['popcorn'],
  'Razor blades': ['razor', 'razors', 'razor blades'],
  Rice: ['rice', 'basmati', 'jasmine rice', 'arborio', 'brown rice', 'microwave rice', 'couscous', 'quinoa'],
  'Rice crackers': ['rice crackers', 'rice cakes'],
  'Salad dressing': ['dressing', 'salad dressing', 'vinaigrette', 'caesar dressing'],
  'Salt & Pepper': ['salt', 'pepper', 'black pepper', 'white pepper', 'peppercorns', 'sea salt', 'salt flakes'],
  'Sauces & Condiments': ['sauce', 'tomato sauce', 'bbq sauce', 'barbecue sauce', 'worcestershire', 'mustard', 'dijon', 'ketchup',
    'relish', 'chutney', 'hot sauce', 'tabasco'],
  'Shampoo & Conditioner': ['shampoo', 'conditioner'],
  Shaving: ['shaving cream', 'shaving gel'],
  Skincare: ['moisturiser', 'moisturizer', 'sunscreen', 'face wash', 'lip balm'],
  Snacks: ['pretzels', 'lollies', 'jerky', 'snacks'],
  'Soft drinks': ['soft drink', 'soft drinks', 'cola', 'coke', 'soda'],
  Soup: ['soup', 'cup a soup', 'tinned soup'],
  'Soy Milk': ['soy milk', 'almond milk', 'oat milk', 'rice milk', 'coconut milk drink'],
  'Sports drinks': ['sports drink', 'sports drinks', 'gatorade', 'powerade'],
  Honey: ['honey'],
  Spreads: ['vegemite', 'nutella', 'spread'],
  Stationery: ['stationery', 'pens', 'sticky tape', 'envelopes'],
  Sugar: ['sugar', 'brown sugar', 'caster sugar', 'icing sugar', 'raw sugar', 'white sugar'],
  Tea: ['tea', 'tea bags', 'green tea', 'chai', 'herbal tea'],
  Tissues: ['tissues'],
  'Toilet cleaning': ['toilet cleaner', 'toilet duck', 'toilet blocks'],
  'Toilet paper': ['toilet paper', 'toilet rolls', 'loo paper'],
  Toothpaste: ['toothpaste', 'toothbrush', 'toothbrushes', 'floss', 'dental floss'],
  Toothpicks: ['toothpicks'],
  Toppings: ['ice cream topping', 'topping', 'sundae topping'],
  Vinegar: ['vinegar', 'balsamic', 'apple cider vinegar', 'white vinegar', 'wine vinegar', 'rice vinegar'],
  Vitamins: ['vitamins', 'vitamin', 'multivitamin', 'fish oil', 'magnesium'],
  Water: ['bottled water', 'spring water'],
  Yeast: ['yeast']
};

// Other headings on Coles' aisle signs that need no extra words (the heading itself is enough), so a
// scanned sign can be matched to them.
const MORE_HEADINGS = ['Biscuits - Savoury', 'Cookware', 'Gardening', 'Health & Beauty', 'Imported international', 'Juice',
  'Lemon juice', 'Make up', 'Nappies', 'Sewing aids', 'Soap & Body wash', 'Spices & Herbs', 'Snacks', 'Water'];
export const SIGN_HEADINGS = [...new Set([...Object.keys(SIGN_WORDS), ...MORE_HEADINGS])].sort((a, b) => a.localeCompare(b));

// Fresh areas aren't on the sign. Items guessed there stay there, unless one of these headings matches.
const FRESH = new Set(['fruit_veg', 'meat_seafood', 'fridge', 'deli', 'frozen', 'liquor', 'bakery']);
const PULLS_FROM_FRESH = new Set(['Eggs', 'Bread', 'Longlife milk', 'Soy Milk']);

// [regex, heading, number of words], longest phrases first.
const RULES = Object.entries(SIGN_WORDS)
  .flatMap(([heading, words]) => words.map((w) => [w, heading]))
  .sort((a, b) => b[0].split(/[ -]/).length - a[0].split(/[ -]/).length || b[0].length - a[0].length)
  .map(([w, heading]) => [pattern(w), heading]);

const clean = (name) => (name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').trim();

// Which sign heading an item comes under, or null.
export function signHeading(name, section = guessSection(name)) {
  const n = clean(name);
  if (!n) return null;
  for (const [re, heading] of RULES) {
    if (!re.test(n)) continue;
    if (FRESH.has(section) && !PULLS_FROM_FRESH.has(heading)) return null;
    return heading;
  }
  return null;
}

// Aisle keys in walking order: 'front' first, then numbers.
export function aisleKeys(guide) {
  const keys = new Set(Object.values(guide?.items || {}).map(String));
  return [...keys].sort((a, b) => (a === 'front' ? -1 : b === 'front' ? 1 : Number(a) - Number(b)));
}
export const aisleId = (key) => `aisle_${key}`;
export const isAisle = (id) => typeof id === 'string' && id.startsWith('aisle_');

export function aisleLabel(key, guide) {
  const name = guide?.names?.[key];
  const head = key === 'front' ? 'Front of store' : `Aisle ${key}`;
  return name ? `${head} · ${name}` : head;
}

// Every group the list can show: the sections, plus one per aisle when there's a guide.
export function allGroups(guide) {
  return [...SECTIONS, ...aisleKeys(guide).map((k) => ({ id: aisleId(k), label: aisleLabel(k, guide), aisle: k }))];
}

// The aisle an item is in, or null. Headings match case-insensitively.
export function guessAisle(name, section, guide) {
  if (!guide?.items) return null;
  const heading = signHeading(name, section);
  if (!heading) return null;
  const want = heading.toLowerCase();
  const hit = Object.entries(guide.items).find(([h]) => h.toLowerCase() === want);
  return hit ? aisleId(String(hit[1])) : null;
}

// Headings the app has no words for (a shop's own, or read from a sign): the heading's own words count,
// e.g. "Gardening" or "Sewing aids". Each part of "A & B" or "A - B" is tried on its own.
function ownHeading(name, section, guide) {
  if (FRESH.has(section)) return null;
  const n = clean(name);
  for (const [heading, aisle] of Object.entries(guide.items)) {
    if (SIGN_WORDS[heading]) continue;
    const parts = heading.toLowerCase().split(/\s*(?:&|,|\band\b|\s-\s)\s*/).map((p) => p.trim()).filter((p) => p.length > 2);
    if (parts.some((p) => pattern(p).test(n) || (/[^s]s$/.test(p) && pattern(p.slice(0, -1)).test(n)))) return aisleId(String(aisle));
  }
  return null;
}

// Where an item goes. remembered: the household's choices ({ 'name': { section } }). A remembered aisle
// wins; a remembered section still gets an aisle from the guide when the item is on the sign.
export function placeFor(name, remembered = {}, guide = null, fallback = null) {
  const key = clean(name);
  const m = remembered[key];
  const saved = typeof m === 'string' ? m : m?.section;
  const keys = new Set(aisleKeys(guide).map(aisleId));
  if (saved && isAisle(saved)) {
    if (keys.has(saved)) return saved;
  }
  const section = (saved && !isAisle(saved) ? saved : null) || fallback || guessSection(key);
  return guessAisle(key, section, guide) || (guide?.items ? ownHeading(key, section, guide) : null) || (isAisle(section) ? guessSection(key) : section);
}

const DRY = ['pantry', 'world', 'snacks', 'drinks', 'household', 'health_beauty', 'baby', 'pet'];

// Groups in the person's walking order. Anything they haven't placed: the front of the store first,
// aisles (by number) where their first dry-goods section is, other sections after, in Coles' order.
export function orderGroups(order = [], guide = null) {
  const groups = allGroups(guide);
  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  const list = order.filter((id) => byId[id]);
  const placed = new Set(list);
  const aisles = groups.filter((g) => g.aisle && !placed.has(g.id));
  const front = aisles.filter((g) => g.aisle === 'front').map((g) => g.id);
  const numbered = aisles.filter((g) => g.aisle !== 'front').map((g) => g.id);
  let at = list.findIndex((id) => DRY.includes(id));
  if (at < 0) {
    // No dry sections placed yet: use Coles' order to find the spot.
    const rest = SECTIONS.map((s) => s.id).filter((id) => !placed.has(id));
    const firstDry = rest.findIndex((id) => DRY.includes(id));
    list.push(...rest.slice(0, firstDry < 0 ? rest.length : firstDry));
    at = list.length;
  }
  list.splice(at, 0, ...numbered);
  list.unshift(...front.filter((id) => !list.includes(id)));
  for (const s of SECTIONS) if (!list.includes(s.id)) list.push(s.id);
  return list.map((id) => byId[id]);
}

export function groupLabel(id, guide) {
  return allGroups(guide).find((g) => g.id === id)?.label || 'Other';
}
