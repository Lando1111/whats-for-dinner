// Aisle numbers from a household's aisle guide (Mitch's Coles sign as the example).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGN_WORDS, placeFor, orderGroups, aisleLabel, signHeading } from '../src/lib/aisles.js';

const guide = JSON.parse(readFileSync(new URL('./fixtures/coles-aisle-guide.json', import.meta.url)));

test('every built-in sign heading is on the sign', () => {
  const onSign = new Set(Object.keys(guide.items).map((h) => h.toLowerCase()));
  for (const h of Object.keys(SIGN_WORDS)) assert.ok(onSign.has(h.toLowerCase()), h);
});

const EXPECT = {
  aisle_front: ['magazine'],
  aisle_0: ['eggs', '12 eggs', 'free range eggs'],
  aisle_1: ['bread', 'wholemeal bread', 'wraps'],
  aisle_2: ['rolled oats', 'cereal', 'weet-bix', 'honey', 'jam', 'peanut butter', 'vegemite', 'chia seeds', 'vitamins'],
  aisle_3: ['coffee', 'tea bags', 'biscuits', 'crackers', 'rice crackers', 'muesli bars', 'long life milk', 'soy milk', 'almond milk'],
  aisle_4: ['potato chips', 'dark chocolate', 'popcorn', 'mixed nuts', 'cashews', 'lollies', 'toothpicks'],
  aisle_5: ['orange juice', 'cordial', 'maple syrup', 'golden syrup', 'soda water', 'jelly crystals', 'tinned peaches'],
  aisle_6: ['spaghetti', 'penne pasta', 'pasta sauce', 'passata', 'pesto', 'jasmine rice', 'basmati rice', 'egg noodles', 'rice noodles',
    'soy sauce', 'fish sauce', 'coconut milk', 'red curry paste', 'taco seasoning', 'tortillas', 'baked beans', 'mi goreng', 'soup'],
  aisle_7: ['plain flour', 'self-raising flour', 'caster sugar', 'brown sugar', 'baking powder', 'vanilla extract', 'chocolate chips',
    'cocoa powder', 'cornflour', 'yeast', 'olive oil', 'balsamic vinegar', 'tomato sauce', 'dijon mustard', 'mayonnaise',
    'chicken stock', 'beef stock cubes', 'ground cumin', 'smoked paprika', 'garlic powder', 'chilli flakes', 'salt', 'black pepper',
    'tinned tomatoes', 'diced tomatoes', 'tomato paste', 'chickpeas', 'kidney beans', 'tuna', 'breadcrumbs', 'panko breadcrumbs',
    'pine nuts', 'slivered almonds', 'sultanas', 'gherkins', 'capers', 'polenta', 'salad dressing', 'pancake mix'],
  aisle_8: ['nappies', 'baby wipes', 'baby food', 'serviettes', 'paper plates'],
  aisle_9: ['shampoo', 'toothpaste', 'deodorant', 'paracetamol', 'sunscreen', 'band-aids', 'body wash', 'razors'],
  aisle_10: ['laundry liquid', 'dishwashing liquid', 'dishwasher tablets', 'bleach', 'sponges', 'fly spray', 'rubber gloves'],
  aisle_11: ['toilet paper', 'bin bags', 'dog food', 'cat food', 'kitty litter'],
  aisle_12: ['paper towel', 'foil', 'cling wrap', 'baking paper', 'tissues', 'batteries', 'light globes'],
  // Fresh areas aren't on the sign and stay as sections.
  fruit_veg: ['lemon juice', 'garlic', 'red pepper', 'fresh coriander', 'garlic cloves', 'tomatoes'],
  meat_seafood: ['chicken thighs', 'salmon fillets', 'beef mince', 'tuna steak'],
  fridge: ['milk', 'cheddar cheese', 'greek yoghurt', 'butter'],
  frozen: ['frozen peas', 'ice cream'],
  bakery: ['croissants', 'sourdough']
};

for (const [want, names] of Object.entries(EXPECT)) {
  test(`goes to ${want}`, () => {
    for (const n of names) assert.equal(placeFor(n, {}, guide), want, n);
  });
}

test('without a guide nothing changes', () => {
  assert.equal(placeFor('spaghetti', {}, null), 'pantry');
  assert.equal(placeFor('eggs', {}, null), 'fridge');
});

test("the household's choices still count", () => {
  assert.equal(placeFor('spaghetti', { spaghetti: { section: 'aisle_7' } }, guide), 'aisle_7');
  // A remembered section still gets its aisle when the item is on the sign.
  assert.equal(placeFor('spaghetti', { spaghetti: { section: 'pantry' } }, guide), 'aisle_6');
  // Moved into a fresh section: stays there.
  assert.equal(placeFor('tuna', { tuna: { section: 'meat_seafood' } }, guide), 'meat_seafood');
  // A remembered aisle the guide no longer has falls back to the guess.
  assert.equal(placeFor('spaghetti', { spaghetti: { section: 'aisle_6' } }, null), 'pantry');
  assert.equal(signHeading(''), null);
});

test('aisles slot in where the dry goods were', () => {
  const mine = ['bakery', 'fruit_veg', 'meat_seafood', 'deli', 'fridge', 'world', 'snacks', 'pantry', 'drinks', 'household',
    'health_beauty', 'baby', 'pet', 'frozen', 'liquor', 'other'];
  const ids = orderGroups(mine, guide).map((g) => g.id);
  assert.deepEqual(ids.slice(0, 6), ['aisle_front', 'bakery', 'fruit_veg', 'meat_seafood', 'deli', 'fridge']);
  assert.deepEqual(ids.slice(6, 20), ['aisle_0', 'aisle_1', 'aisle_2', 'aisle_3', 'aisle_4', 'aisle_5', 'aisle_6', 'aisle_7', 'aisle_8',
    'aisle_9', 'aisle_10', 'aisle_11', 'aisle_12', 'world']);
  assert.equal(ids.length, 30);
  assert.equal(new Set(ids).size, 30);
  // Saved order wins once aisles are placed.
  const moved = orderGroups(['aisle_12', ...ids.filter((id) => id !== 'aisle_12')], guide).map((g) => g.id);
  assert.equal(moved[0], 'aisle_12');
  // No saved order, no guide: Coles' order as before.
  assert.equal(orderGroups([], null)[0].id, 'fruit_veg');
  assert.equal(orderGroups([], guide).length, 30);
});

test('labels', () => {
  assert.equal(aisleLabel('6', guide), 'Aisle 6 · Pasta, rice, Asian & Mexican');
  assert.equal(aisleLabel('front', guide), 'Front of store · Magazines');
});

test("a shop's own headings match items by their own words", () => {
  const own = { items: { Gardening: '10', 'Party & Gifts': '4' } };
  assert.equal(placeFor('gardening gloves', {}, own), 'aisle_10');
  assert.equal(placeFor('gift cards', {}, own), 'aisle_4');
  assert.equal(placeFor('carrots', {}, own), 'fruit_veg');
});
