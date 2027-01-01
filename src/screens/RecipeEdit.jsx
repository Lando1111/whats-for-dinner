import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useRecipes, useMissingRecipes, saveRecipe, deleteRecipe, setRecipePhoto, SEASON_LIST, PROTEINS, MEAL_TYPES, OCCASIONS, EXTRAS_NAME } from '../lib/data.js';
import { parseIngredients, parseMethod, guessProtein, parseNumber } from '../lib/parse.js';
import { editQty } from '../lib/units.js';
import { readSharedText } from '../lib/sharetext.js';
import { supabase, friendly } from '../lib/supabase.js';
import { go, back } from '../lib/router.js';
import { draftName, readDraft, saveDraft, clearDraft } from '../lib/drafts.js';
import { useHold } from '../lib/update.js';
import { Icon } from '../icons.jsx';
import { PhotoImport } from './PhotoImport.jsx';
import { PickPhoto } from '../PickPhoto.jsx';

// Android's number pad has no '/', so the amount box gets its own fraction keys while it's in use.
const FRACTION_KEYS = ['¼', '⅓', '½', '⅔', '¾', '/'];
const blankLine = () => ({ quantity: '', unit: '', name: '', note: '', ok: true });
const qtyText = (q) => (q == null || q === '' ? '' : typeof q === 'number' ? editQty(q) : q);

// Which measuring system a recipe website uses. Australian sites (.au) use 250 ml cups and 20 ml tablespoons;
// RecipeTin Eats and most international sites use 250 ml cups and 15 ml tablespoons ("metric").
// US only with clear US signs; the person can change it on the form.
const SITE_SYSTEMS = { 'recipetineats.com': 'metric', 'bbcgoodfood.com': 'UK', 'jamieoliver.com': 'UK', 'allrecipes.com': 'US', 'foodnetwork.com': 'US', 'seriouseats.com': 'US', 'nytimes.com': 'US', 'bonappetit.com': 'US' };
function siteSystem(site = '', text = '') {
  const host = site.replace(/^www\./, '');
  const known = Object.entries(SITE_SYSTEMS).find(([d]) => host === d || host.endsWith(`.${d}`));
  if (known) return known[1];
  if (/\.au$/.test(host)) return 'AU';
  if (/\.uk$/.test(host)) return 'UK';
  if (/\b(\d+\s*-?\s*ounces?|oz|pounds?|lbs?|quarts?|pints?|sticks? of butter)\b|\d(?:oz|lbs?)\b|°\s?F\b/i.test(text)) return 'US';
  return 'metric';
}

export function RecipeEdit({ id, household, say, userId }) {
  const recipes = useRecipes();
  const found = id && id !== 'new' ? recipes?.find((r) => r.id === id) : null;
  const kept = useRef(null); // a refresh must never close the form while someone is typing in it
  if (found || kept.current?.id !== id) kept.current = found;
  const existing = kept.current;
  const checking = useMissingRecipes(id === 'new' || existing ? [] : [id]);
  if (id !== 'new' && !existing && (recipes === null || checking)) return <main class="main no-tabs"><p class="cap">Loading…</p></main>;
  if (id !== 'new' && !existing) return <main class="main no-tabs"><p>That recipe isn't here any more.</p></main>;
  return <Form key={id} existing={existing} household={household} say={say} userId={userId} />;
}

// Something shared from another app, waiting to be read into a new recipe.
const sharedWaiting = () => { try { return !!(sessionStorage.getItem('wfd-share') || sessionStorage.getItem('wfd-share-text')); } catch { return false; } };

// Where this form's unfinished recipe is kept, and the one left there last time. A shared recipe never
// replaces a half-typed one: it gets a place of its own.
function openDraft(userId, household, existing) {
  const name = (what) => draftName(userId, household.id, `recipe:${what}`);
  if (existing) return { name: name(existing.id), found: readDraft(name(existing.id)) };
  const typed = readDraft(name('new'));
  if (sharedWaiting()) return { name: name(typed ? 'shared' : 'new'), found: null };
  const shared = !typed && readDraft(name('shared'));
  return shared ? { name: name('shared'), found: shared } : { name: name('new'), found: typed };
}

function Form({ existing, household, say, userId }) {
  useHold(); // an app update waits until this is closed
  const [{ name: draft, found }] = useState(() => openDraft(userId, household, existing));
  const [blank] = useState(() => ({ r: {
    title: existing?.title || '',
    servings: existing?.servings || 4,
    measure_system: existing?.measure_system || 'AU',
    meal_type: existing?.meal_type || 'dinner',
    protein: existing?.protein || null,
    seasons: existing?.seasons || ['all'],
    occasions: existing?.occasions || [],
    makes_leftovers: existing?.makes_leftovers || false,
    source_note: existing?.source_note || '',
    source_url: existing?.source_url || ''
  },
  lines: existing?.ingredients?.length
    ? existing.ingredients.map((i) => ({ ...i, quantity: qtyText(i.quantity), unit: i.unit || '', note: i.note || '', ok: true }))
    : [blankLine()],
  method: (existing?.method || []).join('\n'),
  paste: null }));
  const from = found || blank;
  const [r, setR] = useState(from.r);
  const [lines, setLines] = useState(from.lines);
  const [method, setMethod] = useState(from.method);
  const [paste, setPaste] = useState(from.paste);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recipeId, setRecipeId] = useState(() => existing?.id || found?.id || crypto.randomUUID()); // kept for every try at saving
  const [restored, setRestored] = useState(found ? 'kept' : null); // 'kept' = showing last time's draft, or the draft just cleared

  // Keep what's been typed on this phone until it's saved.
  const typed = (d) => JSON.stringify([d.r, d.lines.filter((l) => l.name || l.quantity || l.unit), d.method, d.paste || null]);
  const dirty = !!photo || typed({ r, lines, method, paste }) !== typed(blank);
  const unsaved = useRef(false);
  const finished = useRef(false);
  const since = useRef(found ? found.since : existing?.updated_at || null); // the version the typing started from
  useLayoutEffect(() => {
    if (finished.current) return;
    unsaved.current = dirty;
    if (dirty) saveDraft(draft, { r, lines, method, paste, id: recipeId, since: since.current, photo: !!photo }); else clearDraft(draft);
  }, [r, lines, method, paste, photo, recipeId]);
  const hadPhoto = useRef(false);
  hadPhoto.current = !!photo;
  useEffect(() => () => { if (unsaved.current && !finished.current) say(`Not saved yet. What you typed is kept for next time${hadPhoto.current ? ', but not the photo' : ''}.`); }, []);
  function done() { finished.current = true; clearDraft(draft); }

  function show(d) { setR(d.r); setLines(d.lines); setMethod(d.method); setPaste(d.paste); }
  function startAgain() {
    setRestored({ r, lines, method, paste, id: recipeId, since: since.current });
    show(blank);
    since.current = existing?.updated_at || null;
    if (!existing) setRecipeId(crypto.randomUUID());
  }
  function undoStartAgain() {
    show(restored);
    since.current = restored.since;
    setRecipeId(restored.id);
    setRestored('kept');
  }
  const [link, setLink] = useState('');
  const [importing, setImporting] = useState(false);
  const [pageFiles, setPageFiles] = useState(null);
  const [previews, setPreviews] = useState(null);
  const [lastPhoto, setLastPhoto] = useState(null);
  const [again, setAgain] = useState(null);

  async function importLink(url) {
    setImporting(true);
    const { data, error } = await supabase.functions.invoke('import-recipe', { body: { url } });
    setImporting(false);
    if (error) {
      let msg = "Couldn't import that page. Try copying the recipe text and using Paste a list.";
      try { const b = await error.context?.json(); if (b?.error) msg = b.error; } catch { /* keep default */ }
      return say(msg, true);
    }
    const parsed = parseIngredients((data.ingredients || []).join('\n')).map((p) => ({ ...p, quantity: qtyText(p.quantity), unit: p.unit || '', note: p.note || '' }));
    const text = (data.ingredients || []).join(' ');
    const measure = siteSystem(data.site, text);
    setR((cur) => ({ ...cur, protein: cur.protein || (parsed.length ? guessProtein(parsed.map((x) => x.name)) : null), title: data.title || cur.title, servings: data.servings || cur.servings, source_url: data.source_url, source_note: data.site, measure_system: measure }));
    if (parsed.length) setLines(parsed);
    if (data.method?.length) setMethod(data.method.join('\n'));
    if (data.image?.data) {
      const bytes = Uint8Array.from(atob(data.image.data), (c) => c.charCodeAt(0));
      setPhoto(new File([bytes], 'from-website', { type: data.image.type }));
    }
    setLink('');
    const flagged = parsed.filter((p) => !p.ok).length;
    say(`Imported from ${data.site}. Check the measurements${flagged ? ` and the ${flagged} highlighted lines` : ''}, then save.`);
  }

  // Recipe text selected on a web page and shared to the app.
  function applySharedText(stored) {
    let shared = { text: stored, title: '' };
    try { shared = JSON.parse(stored); } catch { /* plain text */ }
    const got = readSharedText(shared.text, shared.title);
    const site = got.url ? new URL(got.url).hostname.replace(/^www\./, '') : '';
    if (got.paste !== undefined) {
      setPaste(got.paste);
      if (got.url) setR((cur) => ({ ...cur, source_url: got.url, source_note: site }));
      return say('Shared text is in Paste a list. Check it, then tap Add these lines.');
    }
    const parsed = parseIngredients(got.ingredients).map((p) => ({ ...p, quantity: qtyText(p.quantity), unit: p.unit || '', note: p.note || '' }));
    setR((cur) => ({ ...cur, title: got.title || cur.title, servings: got.servings || cur.servings, source_url: got.url || cur.source_url, source_note: site || cur.source_note, measure_system: siteSystem(site, `${got.ingredients}\n${got.method}`), protein: cur.protein || (parsed.length ? guessProtein(parsed.map((x) => x.name)) : null) }));
    if (parsed.length) setLines(parsed);
    if (got.method) setMethod(parseMethod(got.method).join('\n'));
    const flagged = parsed.filter((p) => !p.ok).length;
    say(`Recipe read from the shared text. Check the measurements${flagged ? ` and the ${flagged} highlighted lines` : ''}, then save.`);
  }

  function applyPhoto(res) {
    setPageFiles(null);
    setAgain(null);
    const parsed = parseIngredients(res.ingredients.join('\n')).map((p) => ({ ...p, quantity: qtyText(p.quantity), unit: p.unit || '', note: p.note || '' }));
    const flagged = parsed.filter((p) => !p.ok).length;
    // Remember the photo and boxes so a section can be read again.
    const samePhotos = (a, b) => a?.length === b?.length && a.every((f, i) => f === b[i]);
    setLastPhoto((prev) => (res.only && prev && samePhotos(prev.files, res.again.files)
      ? { ...prev, rotations: res.again.rotations, boxes: { ...prev.boxes, ...res.again.boxes } }
      : res.only && prev && prev.files?.[0] === res.again.files[0]
        ? { ...res.again, boxes: { ...prev.boxes, ...res.again.boxes } } // pages added or removed
        : { ...res.again }));
    if (res.only === 'ingredients') {
      if (!parsed.length) return say("Still couldn't find ingredients in that box. Try a new photo, or type them in.", true);
      setLines(parsed);
      setPreviews((p) => ({ ...p, ingredients: res.previews.ingredients }));
      return say(`Read ${parsed.length} ingredients again${flagged ? `. Check the ${flagged} highlighted` : ''}.`);
    }
    if (res.only === 'method') {
      if (!res.method.length) return say("Still couldn't read the method. Try a new photo, or type it in.", true);
      setMethod(res.method.join('\n'));
      setPreviews((p) => ({ ...p, method: res.previews.method }));
      return say(`Read ${res.method.length} steps again.`);
    }
    const keep = lines.filter((l) => l.name.trim());
    if (parsed.length) setLines([...keep, ...parsed]);
    if (res.method.length) setMethod((m) => [m.trim(), ...res.method].filter(Boolean).join('\n'));
    setR((cur) => ({
      ...cur,
      title: cur.title || res.title,
      servings: res.servings || cur.servings,
      measure_system: res.system,
      protein: cur.protein || (parsed.length ? guessProtein([...keep, ...parsed].map((x) => x.name)) : null)
    }));
    if (res.dish) setPhoto(new File([res.dish], 'from-page.jpg', { type: 'image/jpeg' }));
    setPreviews(res.previews);
    say(parsed.length
      ? `Read ${parsed.length} ingredients${res.method.length ? ` and ${res.method.length} steps` : ''}. Check them against the photo${flagged ? `, especially the ${flagged} highlighted` : ''}.`
      : "Couldn't find ingredients in that box. Try again with the page flatter, or type them in.", !parsed.length);
  }

  // "Not right?" under each photo preview: adjust the boxes on the same photo, or use a new photo.
  function readAgain(section) {
    const done = previews?.[section]?.length > 0;
    const hasBoxes = lastPhoto?.boxes?.[section]?.length > 0;
    return (
      <div class="row-head" style="gap:8px;flex-wrap:wrap;margin:4px 0 12px">
        <span class="cap" style="font-weight:700">{done ? 'Not right?' : 'Read it from a photo:'}</span>
        {lastPhoto && (
          <button type="button" class="btn outline sm" onClick={() => setAgain({ only: section, files: lastPhoto.files, start: lastPhoto })}>
            <Icon name="edit" size={18} />{hasBoxes ? 'Adjust the boxes' : 'Same photo'}
          </button>
        )}
        <PickPhoto class="btn outline sm" title={section === 'ingredients' ? 'New photo of the ingredients' : 'New photo of the method'} label="New photo"
          onFile={(f) => setAgain({ only: section, files: [f], start: null })} onFiles={(fs) => setAgain({ only: section, files: fs, start: null })} />
      </div>
    );
  }

  useEffect(() => {
    let shared = null, sharedText = null;
    try {
      shared = sessionStorage.getItem('wfd-share'); sessionStorage.removeItem('wfd-share');
      sharedText = sessionStorage.getItem('wfd-share-text'); sessionStorage.removeItem('wfd-share-text');
    } catch { /* ignore */ }
    if (existing) return;
    if (sharedText) applySharedText(sharedText);
    else if (shared) importLink(shared);
  }, []);

  const set = (k, v) => setR({ ...r, [k]: v });
  const setLine = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v, ok: true } : l)));
  const [qtyFocus, setQtyFocus] = useState(null); // which amount box is being typed in

  // One ingredient line (main list or garnish & toppings).
  const row = (l, i) => (
    <div class={`ing-row${l.ok === false ? ' flag' : ''}`}>
      <input class="field sm" aria-label="Amount" inputmode="decimal" value={l.quantity} onInput={(e) => setLine(i, 'quantity', e.currentTarget.value)} placeholder={l.name ? '' : '1½'}
        onFocus={() => setQtyFocus(i)}
        onBlur={(e) => { setQtyFocus((f) => (f === i ? null : f)); const v = e.currentTarget.value.trim(); if (v && parseNumber(v) == null) setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ok: false } : x))); }} />
      <input class="field sm" aria-label="Unit" value={l.unit} onInput={(e) => setLine(i, 'unit', e.currentTarget.value)} placeholder={l.name ? '' : 'cup'} />
      <input class="field sm" aria-label="Ingredient" value={l.note ? `${l.name}, ${l.note}` : l.name}
        onInput={(e) => { const v = e.currentTarget.value; const c = v.indexOf(','); setLines(lines.map((x, j) => (j === i ? { ...x, name: c > 0 ? v.slice(0, c).trim() : v, note: c > 0 ? v.slice(c + 1).trim() : '', ok: true } : x))); }}
        placeholder={l.garnish ? 'lime wedges' : 'plain flour, sifted'} />
      <button type="button" class="icon-btn" aria-label="Remove line" onClick={() => { const rest = lines.filter((_, j) => j !== i); setLines(rest.some((x) => !x.garnish) ? rest : [blankLine(), ...rest]); }}><Icon name="close" size={18} /></button>
      {qtyFocus === i && (
        <div class="frac-keys" role="group" aria-label="Fractions">
          {FRACTION_KEYS.map((k) => (
            <button type="button" aria-label={k === '/' ? 'Slash' : k} onPointerDown={(e) => e.preventDefault()} onClick={() => typeFraction(i, k)}>{k}</button>
          ))}
        </div>
      )}
    </div>
  );

  // A fraction key: put it where the cursor is and keep the keyboard open.
  function typeFraction(i, key) {
    const el = document.activeElement;
    const v = String(lines[i].quantity ?? '');
    const at = el?.selectionStart ?? v.length, end = el?.selectionEnd ?? v.length;
    const next = v.slice(0, at) + key + v.slice(end);
    setLine(i, 'quantity', next);
    requestAnimationFrame(() => { try { el?.setSelectionRange(at + key.length, at + key.length); } catch { /* not a text box */ } });
  }

  function toggleSeason(s) {
    if (s === 'all') return set('seasons', ['all']);
    const cur = r.seasons.filter((x) => x !== 'all');
    const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s];
    set('seasons', next.length ? next : ['all']);
  }

  function applyPaste() {
    // A whole copied recipe card (Ingredients / Method headings) also fills the name, serves and method.
    const card = readSharedText(paste);
    const whole = card.paste === undefined;
    const parsed = parseIngredients(whole ? card.ingredients : paste).map((p) => ({ ...p, quantity: qtyText(p.quantity), unit: p.unit || '', note: p.note || '' }));
    const keep = lines.filter((l) => l.name.trim());
    setLines([...keep, ...parsed]);
    const us = /\b(cups?|tbsp|tsp|tablespoons?|teaspoons?)\b/i.test(paste) && /(\b|\d)(oz|lbs?)\b|°\s?F\b/i.test(paste);
    setR((cur) => ({
      ...cur,
      protein: cur.protein || (parsed.length ? guessProtein([...keep, ...parsed].map((x) => x.name)) : null),
      title: cur.title.trim() || (whole && card.title) || cur.title,
      servings: whole && card.servings && !existing ? card.servings : cur.servings,
      measure_system: us ? 'US' : cur.measure_system
    }));
    if (whole && card.method && !method.trim()) setMethod(parseMethod(card.method).join('\n'));
    setPaste(null);
    const flagged = parsed.filter((p) => !p.ok).length;
    say(flagged ? `${parsed.length} lines added. Check the ${flagged} highlighted.` : `${parsed.length} lines added`);
  }

  async function save(e) {
    e.preventDefault();
    if (!r.title.trim()) return say('Give the recipe a name first.', true);
    setBusy(true);
    try {
      const id = await saveRecipe({ ...r, id: recipeId, method: parseMethod(method) }, lines, household.id, !existing);
      if (photo) {
        try { await setRecipePhoto({ id, photo_path: existing?.photo_path || null }, photo, household.id); }
        catch { clearDraft(draft); unsaved.current = false; say("The recipe is saved, but the photo isn't. Tap Save recipe to try again.", true); setBusy(false); return; }
      }
      done();
      say('Recipe saved');
      go(`recipe/${id}`);
    } catch (err) { say(friendly(err), true); }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Delete ${existing.title}? This can't be undone.`)) return;
    try { await deleteRecipe(existing); done(); say('Recipe deleted'); go('recipes'); } catch (err) { say(friendly(err), true); }
  }

  return (
    <main class="main no-tabs">
      <header class="row-head" style="gap:4px">
        <button class="icon-btn" aria-label="Cancel" style="margin-left:-10px" onClick={() => back(existing ? `recipe/${existing.id}` : 'recipes')}><Icon name="close" /></button>
        <h1 class="title">{existing ? 'Edit recipe' : 'New recipe'}</h1>
      </header>

      {restored && (restored === 'kept' || !dirty) && (
        <div class="card" role="status" style="padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;background:var(--butter)">
          <span style="flex:1;min-width:180px">{restored !== 'kept' ? 'Cleared.' : `${existing ? "Here are the changes you hadn't saved" : "Here's the recipe you hadn't finished"}.${found.photo ? ' Add the photo again.' : ''}${existing && since.current !== existing.updated_at ? ' The recipe has been changed since, and saving replaces that.' : ''}`}</span>
          <button type="button" class="link" onClick={restored === 'kept' ? startAgain : undoStartAgain}>{restored === 'kept' ? (existing ? 'Discard changes' : 'Start again') : 'Undo'}</button>
        </div>
      )}
      {!existing && (
        <form onSubmit={(e) => { e.preventDefault(); if (link.trim()) importLink(link.trim()); }} class="card" style="padding:12px;display:flex;flex-direction:column;gap:8px">
          <label class="lbl" for="link" style="margin:0">Import from a website</label>
          <div style="display:flex;gap:8px">
            <input id="link" class="field" type="url" inputmode="url" placeholder="Paste a recipe link" value={link} onInput={(e) => setLink(e.currentTarget.value)} />
            <button class="btn outline" style="height:48px;padding:0 14px" disabled={!link.trim() || importing}>{importing ? 'Reading…' : 'Import'}</button>
          </div>
          <span class="cap">{importing ? 'Reading the recipe from the website…' : 'Tip: on a recipe website, tap Share → What\'s for Dinner? to do this in one step. If a site won\'t import, select the recipe text and share that instead.'}</span>
          <PickPhoto title="Photos of a recipe" label="Read a recipe from photos" style="height:48px" onFile={(f) => setPageFiles([f])} onFiles={setPageFiles} />
          <span class="cap">From a cookbook or recipe card. The text is read on this phone.</span>
        </form>
      )}
      {pageFiles && <PhotoImport files={pageFiles} onDone={applyPhoto} onCancel={() => setPageFiles(null)} />}
      {again && <PhotoImport key={`${again.only}-${again.files[0].name}-${again.files[0].lastModified}-${again.files.length}`} files={again.files} only={again.only} start={again.start} onDone={applyPhoto} onCancel={() => setAgain(null)} />}

      <form id="rf" onSubmit={save} style="display:flex;flex-direction:column;gap:16px">
        <div>
          <label class="lbl" for="t">Name</label>
          <input id="t" class="field" required maxLength={120} value={r.title} onInput={(e) => set('title', e.currentTarget.value)} placeholder="e.g. Beef & bean chilli" />
        </div>

        <div class="row-head" style="gap:12px">
          <PickPhoto title="Photo of the dish" style="height:44px;font-size:14px" label={photo || existing?.photo_path ? 'Change photo' : 'Add a photo'} onFile={setPhoto} />
          <span class="cap">{photo ? (photo.name === 'from-website' ? "Using the website's photo" : photo.name === 'from-page.jpg' ? 'Using the picture from the page' : 'Photo chosen') : 'Optional. Take one or pick from your gallery.'}</span>
        </div>

        <div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
          <div>
            <span class="lbl" style="display:block">Serves</span>
            <span style="display:flex;align-items:center;gap:8px">
              <button type="button" class="icon-btn" style="border:2px solid var(--ls)" aria-label="Fewer serves" onClick={() => set('servings', Math.max(1, r.servings - 1))}>−</button>
              <span style="min-width:28px;text-align:center;font-weight:700">{r.servings}</span>
              <button type="button" class="icon-btn" style="border:2px solid var(--ls)" aria-label="More serves" onClick={() => set('servings', Math.min(50, r.servings + 1))}>+</button>
            </span>
          </div>
          <div style="flex:1;min-width:220px">
            <span class="lbl" style="display:block">Measurements in the source</span>
            <div class="seg" role="group" aria-label="Measurements in the source">
              {[['AU', 'Australian'], ['US', 'US'], ['UK', 'UK'], ['metric', 'Metric']].map(([v, l]) => (
                <button type="button" aria-pressed={r.measure_system === v ? 'true' : 'false'} onClick={() => set('measure_system', v)}>{l}</button>
              ))}
            </div>
          </div>
        </div>

        <section>
          <div class="row-head" style="justify-content:space-between">
            <h2 class="lbl" style="margin:0">Ingredients</h2>
            <button type="button" class="link" onClick={() => setPaste(paste === null ? '' : null)}>{paste === null ? 'Paste a list' : 'Cancel paste'}</button>
          </div>
          {previews?.ingredients?.length > 0 && (
            <details class="card compare" open>
              <summary>Compare with the photo</summary>
              {previews.ingredients.map((u, i) => <img src={u} alt={`Ingredients from the photo, part ${i + 1}`} />)}
            </details>
          )}
          {previews?.ingredients?.length > 0 && readAgain('ingredients')}
          {paste !== null && (
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
              <label class="sr" for="paste">Paste ingredients</label>
              <textarea id="paste" class="field area" rows={6} value={paste} onInput={(e) => setPaste(e.currentTarget.value)} placeholder={'One per line, or a whole copied recipe, e.g.\n500 g beef mince\n1 brown onion, diced\n2 x 400 g tins kidney beans'} />
              <button type="button" class="btn outline" disabled={!paste.trim()} onClick={applyPaste}>Add these lines</button>
            </div>
          )}
          <div style="display:flex;flex-direction:column;gap:6px">
            <div class="ing-row cap" aria-hidden="true"><span>Amount</span><span>Unit</span><span>Ingredient, note</span><span /></div>
            {lines.map((l, i) => [l, i]).filter(([l]) => !l.garnish).map(([l, i]) => row(l, i))}
            {lines.some((l) => l.ok === false) && <span class="cap" style="color:var(--beet);font-weight:600">Highlighted lines didn't read cleanly. Check the amount and unit.</span>}
            <button type="button" class="link" style="align-self:flex-start;padding:0" onClick={() => setLines([...lines, blankLine()])}>+ Add an ingredient</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:16px">
            <h3 class="lbl" style="margin:0">Garnish &amp; toppings</h3>
            {!lines.some((l) => l.garnish) && <span class="cap">Served with it, like taco toppings, fresh herbs or lime wedges. They still go on the shopping list.</span>}
            {lines.map((l, i) => [l, i]).filter(([l]) => l.garnish).map(([l, i]) => row(l, i))}
            <button type="button" class="link" style="align-self:flex-start;padding:0" onClick={() => setLines([...lines, { ...blankLine(), garnish: true }])}>+ Add a garnish or topping</button>
          </div>
        </section>

        <div>
          <label class="lbl" for="m">Method</label>
          {previews?.method?.length > 0 && (
            <details class="card compare">
              <summary>Compare with the photo</summary>
              {previews.method.map((u, i) => <img src={u} alt={`Method from the photo, part ${i + 1}`} />)}
            </details>
          )}
          {(previews?.method?.length > 0 || lastPhoto) && readAgain('method')}
          <textarea id="m" class="field area" rows={6} value={method} onInput={(e) => setMethod(e.currentTarget.value)} placeholder={'One step per line'} />
        </div>

        <section style="display:flex;flex-direction:column;gap:8px">
          <h2 class="lbl" style="margin:0">Type</h2>
          <div class="chips">
            {MEAL_TYPES.map(([v, l]) => <button type="button" class="chipbtn" aria-pressed={r.meal_type === v ? 'true' : 'false'} onClick={() => set('meal_type', v)}>{l}</button>)}
          </div>
          <span class="cap">Only dinners are used by Fill the week. The rest go in {EXTRAS_NAME}.</span>
          <h2 class="lbl" style="margin:8px 0 0">Protein</h2>
          <div class="chips">
            {PROTEINS.map(([v, l]) => <button type="button" class="chipbtn sage" aria-pressed={r.protein === v ? 'true' : 'false'} onClick={() => set('protein', r.protein === v ? null : v)}>{l}</button>)}
          </div>
          <h2 class="lbl" style="margin:8px 0 0">Season</h2>
          <div class="chips">
            {SEASON_LIST.map(([v, l]) => <button type="button" class="chipbtn duck" aria-pressed={r.seasons.includes(v) ? 'true' : 'false'} onClick={() => toggleSeason(v)}>{l}</button>)}
          </div>
          <h2 class="lbl" style="margin:8px 0 0">Good for</h2>
          <div class="chips">
            {OCCASIONS.map(([v, l]) => (
              <button type="button" class="chipbtn butter" aria-pressed={r.occasions.includes(v) ? 'true' : 'false'}
                onClick={() => set('occasions', r.occasions.includes(v) ? r.occasions.filter((x) => x !== v) : [...r.occasions, v])}>{l}</button>
            ))}
            <button type="button" class="chipbtn butter" aria-pressed={r.makes_leftovers ? 'true' : 'false'} onClick={() => set('makes_leftovers', !r.makes_leftovers)}>Makes leftovers</button>
          </div>
          <span class="cap">Fill the week uses Weekend and Slow cooking meals on weekend nights, and Weeknight meals on the others.</span>
        </section>

        <div>
          <label class="lbl" for="src">Where it's from</label>
          <input id="src" class="field" maxLength={120} value={r.source_note} onInput={(e) => set('source_note', e.currentTarget.value)} placeholder="e.g. Family favourites, p. 42" />
          <input class="field" style="margin-top:8px" type="url" aria-label="Website link" value={r.source_url} onInput={(e) => set('source_url', e.currentTarget.value)} placeholder="Website link (optional)" />
        </div>

        {existing && <button type="button" class="link" style="align-self:center" onClick={remove}><span style="display:inline-flex;align-items:center;gap:6px"><Icon name="trash" size={18} />Delete recipe</span></button>}
      </form>

      <div class="footer-bar">
        <button class="btn block" form="rf" disabled={busy}>{busy ? 'Saving…' : 'Save recipe'}</button>
      </div>
    </main>
  );
}
