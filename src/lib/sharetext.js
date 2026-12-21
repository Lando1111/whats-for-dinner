// Recipe text shared from a browser (select the recipe on the page → Share → What's for Dinner?).
// Works on sites the link importer can't read, e.g. ones behind a "browsers only" check. Plain rules, no AI.
import { splitRecipeText } from './parse.js';
import { findServings, tidyTitle } from './ocrtext.js';

// Headings that end the method on recipe cards (WP Recipe Maker, Tasty Recipes and similar).
const STOP = /^\s*(notes?|recipe notes|nutrition(?: information| facts| per serving)?|video|did you make this|tried this recipe|keyword|course|cuisine|equipment)\b.*$/im;
// Lines near the top of a card that aren't the recipe's name.
const META = /^(?:(?:prep|cook|total|inactive|resting|marinating|chilling|additional|active)\s+time|servings?|serves|yield|makes|calories|author|by\s|course|cuisine|keyword|cost|equipment|print|pin|rate|jump to|save|share|\d+(?:\.\d+)?\s*(?:from|stars?|votes?|reviews?)|\d+\s*(?:minutes?|mins?|hours?|hrs?)\b)/i;
const CHECKBOX = /[▢☐□◻■●•·]/g;

/** A link shared along with the text, without Chrome's "#:~:text=" highlight. */
export function sharedLink(raw) {
  const m = (raw || '').match(/https?:\/\/\S+/);
  return m ? m[0].replace(/#:~:text=.*$/, '').replace(/[)"'”.,]+$/, '') : '';
}

/** Does shared text look like a recipe rather than just a link? */
export function looksLikeRecipeText(raw) {
  const t = (raw || '').replace(/https?:\/\/\S+/g, '').trim();
  return t.split(/\n/).filter((l) => l.trim()).length >= 3 && t.length >= 40;
}

/**
 * Shared text → { title, servings, ingredients, method, url } (ingredients and method as text for the
 * normal parsers), or { paste } when there are no Ingredients / Method headings to go by.
 */
export function readSharedText(raw) {
  const url = sharedLink(raw);
  let text = (raw || '')
    .replace(/\r/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(CHECKBOX, '')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n')
    .replace(/^\s*["“”]+|["“”]+\s*$/g, '') // Chrome wraps a shared selection in quotes
    .replace(/\n{2,}/g, '\n')
    .trim();
  const split = splitRecipeText(text);
  if (!split) return { paste: text, url };

  const head = text.slice(0, text.search(/^\s*ingredients\b.*$/im));
  const titleLine = head.split('\n').find((l) => l.length >= 3 && l.length <= 80 && !META.test(l) && !/[.!?]$/.test(l));
  const stop = split.method.search(STOP);
  const method = stop >= 0 ? split.method.slice(0, stop) : split.method;
  const ingredients = split.ingredients.split(STOP)[0];
  return {
    title: titleLine ? tidyTitle(titleLine) : '',
    servings: findServings(head) || findServings(text),
    ingredients: ingredients.trim(),
    method: method.trim(),
    url
  };
}
