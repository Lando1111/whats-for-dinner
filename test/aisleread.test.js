// Reading a photographed aisle sign into an aisle guide (text from Tesseract, rules only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSignLine, parseSign, knownHeading, suggestNames, validAisle } from '../src/lib/aisleread.js';

const read = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const truth = read('coles-aisle-guide.json').items;
const ocr = read('coles-sign-ocr.json').lines;

test('two columns on one line, index letters dropped', () => {
  assert.deepEqual(parseSignLine('B Baby 8 Dog food 11'), [{ heading: 'Baby', aisle: '8' }, { heading: 'Dog food', aisle: '11' }]);
  assert.deepEqual(parseSignLine('M Magazines front S Salad dressing 7 |'), [{ heading: 'Magazines', aisle: 'front' }, { heading: 'Salad dressing', aisle: '7' }]);
  assert.deepEqual(parseSignLine('Biscuits - Savoury 3 Foil & Wrap 12 4'), [{ heading: 'Biscuits - Savoury', aisle: '3' }, { heading: 'Foil & Wrap', aisle: '12' }]);
  assert.deepEqual(parseSignLine('Chocolate 4 Honey . 2'), [{ heading: 'Chocolate', aisle: '4' }, { heading: 'Honey', aisle: '2' }]);
});

test('a misread number leaves the aisle blank', () => {
  assert.deepEqual(parseSignLine('Lemon juice i R Razor blades 9 1'), [{ heading: 'Lemon juice', aisle: null }, { heading: 'Razor blades', aisle: '9' }]);
  assert.deepEqual(parseSignLine('Make up 9 Salt & Pepper yi'), [{ heading: 'Make up', aisle: '9' }, { heading: 'Salt & Pepper', aisle: null }]);
  assert.deepEqual(parseSignLine('Sewing aids PY 10'), [{ heading: 'Sewing aids', aisle: '10' }]);
});

test('near spellings snap to known headings', () => {
  assert.equal(knownHeading('Hosiery, Underwear & So'), 'Hosiery, Underwear & Socks');
  assert.equal(knownHeading('Shampoo & Conditionor'), 'Shampoo & Conditioner');
  assert.equal(knownHeading('Gardenning'), 'Gardening');
  assert.equal(knownHeading('Coles App'), null);
});

test("Mitch's sign: most of it right, nothing made up", () => {
  const got = parseSign(ocr);
  const right = got.filter((g) => truth[g.heading] === g.aisle).length;
  const extra = got.filter((g) => !(g.heading in truth));
  assert.deepEqual(extra, []);
  assert.ok(right >= 115, `right: ${right}`);
  assert.ok(got.length >= 120);
});

test('short aisle names', () => {
  const names = suggestNames(truth);
  assert.equal(names['6'], 'Pasta, rice & Asian');
  assert.equal(names['3'], 'Biscuits, tea & coffee');
  assert.equal(names.front, 'Magazines');
  assert.equal(names['11'], 'Pet food & toilet paper');
});

test('valid aisles', () => {
  for (const a of ['0', '12', 'front', ' 7 ']) assert.ok(validAisle(a), a);
  for (const a of ['', null, 'x', '123', '-1']) assert.ok(!validAisle(a), String(a));
});
