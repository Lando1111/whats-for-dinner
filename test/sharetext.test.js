import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSharedText, looksLikeRecipeText, sharedLink } from '../src/lib/sharetext.js';
import { parseIngredients, parseMethod } from '../src/lib/parse.js';

const card = readFileSync(new URL('./fixtures/shared-recipe-card.txt', import.meta.url), 'utf8');

test('shared recipe card from a browser', () => {
  assert.ok(looksLikeRecipeText(card));
  const r = readSharedText(card);
  assert.equal(r.title, 'Salmon Bowls');
  assert.equal(r.servings, 5);
  assert.equal(r.url, 'https://tastesbetterfromscratch.com/salmon-bowls/');
  const ing = parseIngredients(r.ingredients);
  assert.equal(ing.length, 18);
  assert.equal(ing[0].name, 'salmon fillets');
  assert.equal(ing[0].quantity, 5);
  assert.ok(!ing.some((l) => /teriyaki|▢/i.test(l.name)));
  const steps = parseMethod(r.method);
  assert.equal(steps.length, 5);
  assert.match(steps[0], /^Whisk/);
  assert.ok(!r.method.includes('Leftover'));
});

test('shared text without headings goes to Paste a list', () => {
  const r = readSharedText('500 g beef mince\n1 brown onion\n2 x 400 g tins kidney beans');
  assert.deepEqual(Object.keys(r).sort(), ['paste', 'url']);
  assert.match(r.paste, /^500 g beef mince/);
});

test('a plain shared link is not recipe text', () => {
  assert.equal(looksLikeRecipeText('Salmon Bowls https://example.com/salmon'), false);
  const long = 'Salmon Bowls with teriyaki sauce, mango and avocado - Tastes Better From Scratch';
  assert.equal(looksLikeRecipeText(`${long} https://example.com/salmon`, long), false);
  assert.equal(looksLikeRecipeText('"5 salmon fillets, 4-6oz each 2 cups dry jasmine rice 1 1/2 cups edamame" https://example.com/s'), true);
  assert.equal(sharedLink('Look https://example.com/a?b=1.'), 'https://example.com/a?b=1');
});

test('a selection that arrives as one line', () => {
  const flat = card.replace(/\n(?!https)/g, ' ');
  assert.ok(looksLikeRecipeText(flat));
  const r = readSharedText(flat, 'Salmon Bowls - Tastes Better From Scratch');
  assert.equal(r.title, 'Salmon Bowls');
  assert.equal(r.servings, 5);
  const ing = parseIngredients(r.ingredients);
  assert.equal(ing.length, 18);
  assert.equal(ing[9].name, 'low-sodium soy sauce');
  assert.match(r.method, /^Whisk/);
  assert.ok(!r.method.includes('Leftover'));
  assert.equal(parseMethod(r.method).length, 5);
});
