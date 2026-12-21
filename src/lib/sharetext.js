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
// Anything more than the page's title counts (a selection can arrive as one line, or cut short);
// text the reader can't split lands in Paste a list, so nothing shared is lost.
export function looksLikeRecipeText(raw, pageTitle = '') {
  const t = (raw || '').replace(/https?:\/\/\S+/g, '').replace(/^\s*["“”]+|["“”]+\s*$/g, '').trim();
  if (pageTitle && t === pageTitle.trim()) return false;
  return t.length >= 40 && (t.split(/\n/).filter((l) => l.trim()).length >= 2 || t.length >= 60);
}

/**
 * Shared text (and the page's title, if sent) → { title, servings, ingredients, method, url } (ingredients and method as text for the
 * normal parsers), or { paste } when there are no Ingredients / Method headings to go by.
 */
export function readSharedText(raw, pageTitle = '') {
  const url = sharedLink(raw);
  let text = (raw || '')
    .replace(/\r/g, '')
    .replace(/https?:\/\/\S+/g, '');
  // Text that arrived as one line: break it at checkbox marks and recipe-card headings.
  const flat = text.split('\n').filter((l) => l.trim()).length < 3;
  if (flat) {
    text = text
      .replace(/\s*[▢☐□◻]\s*/g, '\n')
      .replace(/\s+(?=(?:Ingredients|Instructions|Method|Directions|Notes|Nutrition|Equipment)\b(?!\s*[a-z]))/g, '\n')
      .replace(/(\b(?:Ingredients|Instructions|Method|Directions|Notes|Nutrition|Equipment)\b)\s+/g, '$1\n')
      .replace(/(\b(?:Servings?|Prep Time|Cook Time|Total Time)\b[^\n]*?\d+(?:\s*(?:minutes?|mins?|hours?))?)\s+/gi, '$1\n');
  }
  text = text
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
    title: tidyTitle(titleLine || pageTitle.replace(/\s+[-|–—:]\s+[^-|–—:]+$/, '')),
    servings: findServings(head) || findServings(text),
    ingredients: ingredients.trim(),
    method: (flat ? method.replace(/([.!?])\s+(?=[A-Z])/g, '$1\n') : method).trim(),
    url
  };
}
