import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { supabase } from '../lib/supabase.js';
import { useRecipes, isoDate } from '../lib/data.js';
import { fetchItems, fetchSections, cachedItems, cachedSections, save, flush, counts, watchQueue, dropRefused, withChanges, fetchNights, cachedNights } from '../lib/shopping.js';
import { onWake, retrySoon } from '../lib/wake.js';
import { forNight } from '../lib/fresh.js';
import { SECTION_LABEL, memoryFor } from '../lib/sections.js';
import { useSectionOrder } from '../lib/prefs.js';
import { placeFor, orderGroups, groupLabel } from '../lib/aisles.js';
import { AisleOrder } from './AisleOrder.jsx';
import { HouseholdSwitch, HouseholdChip } from './HouseholdSwitch.jsx';
import { parseIngredient } from '../lib/parse.js';
import { formatAmount } from '../lib/units.js';
import { useBack } from '../lib/back.js';
import { Icon } from '../icons.jsx';
import { confetti, buzz, motionOn } from '../lib/motion.js';
import { eggsOn, secretWord } from '../lib/eggs.js';
import { secret } from '../lib/trophies.js';
import { byPlace, placeItem, moveTo } from '../lib/itemorder.js';

const UNDO_MS = 5000;
const LEAVE_MS = 280; // ticked rows slide away before they move to Bought

export function Shopping({ household, say, userId, memberships }) {
  const [switching, setSwitching] = useState(false);
  const recipes = useRecipes() || [];
  const titleOf = useMemo(() => Object.fromEntries(recipes.map((r) => [r.id, r.title])), [recipes]);
  const [items, setItems] = useState(() => cachedItems(household.id));
  const [nights, setNights] = useState(() => cachedNights(household.id)); // cooked nights, for fresh items' 'For Thu 10 Dec'
  const [sections, setSections] = useState(() => cachedSections(household.id) || {});
  const [sectionsLoaded, setSectionsLoaded] = useState(() => !!cachedSections(household.id));
  const [loaded, setLoaded] = useState(false); // the latest list has arrived since this screen opened
  const [queued, setQueued] = useState(counts); // changes not yet confirmed by the server
  useEffect(() => { setQueued(counts()); return watchQueue(setQueued); }, []);
  const loadNo = useRef(0);
  const [aisles, setAisles] = useState(false);
  const aisleOrder = useSectionOrder();
  const guide = household.settings?.aisle_guide || null;
  const [tab, setTab] = useState('buy');
  const [offline, setOffline] = useState(!navigator.onLine);
  const [text, setText] = useState('');
  const [pending, setPending] = useState({}); // id → true while the undo timer runs
  const [leaving, setLeaving] = useState({}); // id → true while the row slides away
  const [removing, setRemoving] = useState({}); // id → true while 'Remove from list' can still be undone
  const [cheer, setCheer] = useState(false); // this person just ticked off the last item
  const [snack, setSnack] = useState(null);
  const [edit, setEdit] = useState(null);
  useBack(() => setEdit(null), !!edit);
  const [note, setNote] = useState('');
  const [itemText, setItemText] = useState(''); // the item as typed, e.g. '2 L milk'
  const [dragging, setDragging] = useState(null); // { id, section, index, y } while an item is being dragged
  const dragRef = useRef(null);
  const listsRef = useRef();
  const timers = useRef({});
  const waiting = useRef({}); // id → the change to save when its 5 s Undo runs out
  const [magic, setMagic] = useState(false); // 'abracadabra': the list shuffles and settles back

  const load = useCallback(async () => {
    const no = ++loadNo.current;
    try {
      if (!navigator.onLine) throw new Error('offline');
      await flush();
      const [it, sec] = await Promise.all([fetchItems(household.id), fetchSections(household.id)]);
      if (no !== loadNo.current) return; // a later load has taken over
      setItems(it); setSections(sec); setSectionsLoaded(true); setLoaded(true); setOffline(false);
      const now = new Date();
      fetchNights(household.id, isoDate(now), isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 13))).then(setNights).catch(() => {});
    } catch { if (no === loadNo.current) { setOffline(true); retrySoon(); } }
  }, [household.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const off = () => setOffline(true);
    addEventListener('offline', off);
    const stop = onWake(load);
    const ch = supabase.channel(`shop-${household.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter: `household_id=eq.${household.id}` }, () => load())
      .subscribe((status) => { if (status === 'SUBSCRIBED') load(); }); // also after a reconnect: anything missed meanwhile
    return () => { stop(); removeEventListener('offline', off); supabase.removeChannel(ch); };
  }, [household.id, load]);

  // Leaving the list (another tab, another app, screen off) ends the Undo time: save those ticks and
  // removals now, or they'd be lost.
  const saveNowRef = useRef(() => {});
  useEffect(() => {
    const saveNow = saveNowRef.current = () => {
      const due = Object.values(waiting.current);
      if (!due.length) return;
      Object.values(timers.current).forEach(clearTimeout);
      timers.current = {}; waiting.current = {};
      const ops = due.map((make) => make());
      setItems((cur) => withChanges(cur, ops));
      setPending({}); setLeaving({}); setRemoving({}); setSnack(null);
      save(...ops);
    };
    const hidden = () => { if (document.visibilityState === 'hidden') saveNow(); };
    document.addEventListener('visibilitychange', hidden);
    addEventListener('pagehide', saveNow);
    return () => { document.removeEventListener('visibilitychange', hidden); removeEventListener('pagehide', saveNow); saveNow(); };
  }, []);

  // Make changes: on screen and kept on the phone at once, then sent when possible.
  async function act(...ops) {
    setItems((cur) => withChanges(cur, ops));
    if (!await save(...ops)) setOffline(true);
  }

  function tick(item) {
    if (pending[item.id]) return undo(item);
    setPending((p) => ({ ...p, [item.id]: true }));
    setSnack({ item, at: Date.now() });
    // Celebrate when the Coles part of the list is done: 'Other' is usually things from elsewhere,
    // so it doesn't count (unless that's all there is).
    const done = (ticked) => {
      const coles = toBuy.filter((i) => sectionOf(i) !== 'other');
      const list = coles.length ? coles : toBuy;
      return list.length > 0 && list.every((i) => ticked(i.id));
    };
    const last = !done((id) => pending[id]) && done((id) => id === item.id || pending[id]);
    if (last) { setCheer(true); confetti(); buzz([20, 60, 40]); secret('clean_sweep', say, 5600); } else buzz(10);
    waiting.current[item.id] = () => ({ type: 'update', id: item.id, fields: { archived_at: new Date().toISOString() } });
    timers.current[item.id] = setTimeout(() => {
      const archive = () => {
        const op = waiting.current[item.id]();
        delete timers.current[item.id]; delete waiting.current[item.id];
        setPending((p) => { const n = { ...p }; delete n[item.id]; return n; });
        setLeaving((p) => { const n = { ...p }; delete n[item.id]; return n; });
        setSnack((s) => (s?.item.id === item.id ? null : s));
        act(op);
      };
      if (!motionOn()) return archive();
      setLeaving((p) => ({ ...p, [item.id]: true }));
      timers.current[item.id] = setTimeout(archive, LEAVE_MS);
    }, UNDO_MS);
  }

  // 'Remove from list': hide it straight away, delete only once the 5 s Undo runs out.
  function remove(item) {
    if (pending[item.id]) undo(item);
    setEdit(null);
    setRemoving((p) => ({ ...p, [item.id]: true }));
    setSnack({ item, at: Date.now(), removed: true });
    buzz(10);
    waiting.current[item.id] = () => ({ type: 'delete', id: item.id });
    timers.current[item.id] = setTimeout(() => {
      const op = waiting.current[item.id]();
      delete timers.current[item.id]; delete waiting.current[item.id];
      setRemoving((p) => { const n = { ...p }; delete n[item.id]; return n; });
      setSnack((s) => (s?.item.id === item.id ? null : s));
      act(op);
    }, UNDO_MS);
  }

  function undo(item) {
    clearTimeout(timers.current[item.id]);
    setRemoving((p) => { const n = { ...p }; delete n[item.id]; return n; });
    delete timers.current[item.id]; delete waiting.current[item.id];
    setPending((p) => { const n = { ...p }; delete n[item.id]; return n; });
    setLeaving((p) => { const n = { ...p }; delete n[item.id]; return n; });
    setSnack((s) => (s?.item.id === item.id ? null : s));
    setCheer(false);
  }

  function add(e) {
    e.preventDefault();
    const word = eggsOn() && secretWord(text);
    if (word) {
      setText('');
      if (word === 'rain') { confetti(); say('Make it rain!'); }
      if (word === 'pizza') { confetti({ shape: 'pizza' }); say('Pizza party!'); }
      if (word === 'shuffle') {
        if (motionOn()) { setMagic(true); setTimeout(() => setMagic(false), 1100); }
        say('Abracadabra! Back in aisle order.');
      }
      buzz(15);
      secret('magic_words', say);
      return;
    }
    const p = parseIngredient(text);
    if (!p) return;
    const name = nameOf(p);
    const mem = memoryFor(name, sections);
    const row = { id: crypto.randomUUID(), household_id: household.id, name, quantity: p.quantity, unit: p.unit, category: placeFor(name, sections, guide), organic: !!mem?.organic, buy_note: mem?.buy_note || null, recipe_ids: [], created_by: userId, created_at: new Date().toISOString(), archived_at: null };
    setText('');
    setCheer(false);
    act({ type: 'add', row });
  }

  // Edit an item's amount and name, typed the same way as adding one.
  const lastSave = useRef('');
  function saveItem(item) {
    const typed = itemText.trim();
    if (!typed || typed === asText(item)) return;
    if (lastSave.current === `${item.id}|${typed}`) return; // Save, then the box losing focus: once is enough
    lastSave.current = `${item.id}|${typed}`;
    const p = parseIngredient(typed);
    if (!p || !p.name) { say("Couldn't read that. Try something like 2 L milk.", true); setItemText(asText(item)); return; }
    const name = nameOf(p);
    const fields = { name, quantity: p.quantity ?? null, unit: p.unit || null };
    if (name.toLowerCase() !== item.name.toLowerCase()) fields.category = placeFor(name, sections, guide);
    act({ type: 'update', id: item.id, fields });
    setEdit((e) => (e && e.id === item.id ? { ...e, ...fields } : e));
    setItemText(asText({ ...item, ...fields }));
    say(`Changed to ${asText({ ...item, ...fields })}`);
  }

  // Remember the household's choice for this item (section, organic, note) for next time.
  function remember(item, patch) {
    const name = item.name.toLowerCase().trim();
    const mem = { section: sectionOf(item), organic: !!item.organic, buy_note: item.buy_note || null, ...(memoryFor(item.name, sections) || {}), ...patch };
    setSections((s) => ({ ...s, [name]: mem }));
    act({ type: 'memory', household_id: household.id, name, ...mem });
  }

  function move(item, section) {
    remember(item, { section });
    act({ type: 'update', id: item.id, fields: { category: section } });
    setEdit(null);
  }

  function setPref(item, fields) {
    remember(item, fields);
    act({ type: 'update', id: item.id, fields });
    setEdit((e) => (e && e.id === item.id ? { ...e, ...fields } : e));
  }

  const toBuy = items.filter((i) => !i.archived_at && !removing[i.id]);
  const bought = items.filter((i) => i.archived_at).sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  // Where each item goes: the household's saved choice, then the built-in guess. The section stored on
  // the item is only used offline before saved choices have loaded.
  // With an aisle guide, items on the sign go under their aisle number instead.
  const sectionOf = (i) => placeFor(i.name, sections, guide, sectionsLoaded || memoryFor(i.name, sections) ? null : i.category);
  const shopGroups = orderGroups(aisleOrder, guide);
  const groups = shopGroups.map((s) => ({ ...s, items: toBuy.filter((i) => sectionOf(i) === s.id).sort(byPlace) })).filter((g) => g.items.length);

  // Drag an item by its grip: up or down to reorder, or into another section to move it there.
  // A copy follows the finger and a line shows where it will go; the list only changes on release.
  function startDrag(e, item) {
    e.preventDefault();
    const section = sectionOf(item);
    const g = groups.find((x) => x.id === section);
    const index = g.items.findIndex((x) => x.id === item.id);
    dragRef.current = { item, from: section, to: { section, index }, y: e.clientY };
    setDragging({ id: item.id, section, index, y: e.clientY });
    buzz(10);
    const onMove = (ev) => moveDrag(ev);
    const onUp = (ev) => { cleanup(); endDrag(ev.type === 'pointerup'); };
    const cleanup = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp); };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }
  function moveDrag(e) {
    const d = dragRef.current;
    if (!d) return;
    // Scroll when dragging near the top, or near the tab bar.
    if (e.clientY > innerHeight - 150) scrollBy(0, 12);
    else if (e.clientY < 90) scrollBy(0, -12);
    const secs = [...listsRef.current.querySelectorAll('section[data-section]')];
    let sec = secs[0];
    for (const el of secs) if (el.getBoundingClientRect().top <= e.clientY) sec = el;
    const rows = [...sec.querySelectorAll('li[data-id]')].filter((r) => r.dataset.id !== d.item.id);
    const index = rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < e.clientY; }).length;
    d.to = { section: sec.dataset.section, index };
    setDragging({ id: d.item.id, section: d.to.section, index, y: e.clientY });
  }
  function endDrag(drop) {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(null);
    if (!d || !drop) return;
    const { item, from, to } = d;
    const target = groups.find((g) => g.id === to.section)?.items || [];
    const ids = moveTo(target.map((x) => x.id), item.id, to.index);
    const before = target.map((x) => x.id);
    if (from === to.section && ids.join() === before.join()) return; // dropped where it was
    const byId = Object.fromEntries([...target, item].map((x) => [x.id, x]));
    const changes = placeItem(ids.map((id) => byId[id]), item.id);
    if (from !== to.section) {
      remember(item, { section: to.section });
      const at = changes.find((c) => c.id === item.id);
      if (at) at.category = to.section; else changes.push({ id: item.id, category: to.section });
    }
    for (const { id, ...fields } of changes) act({ type: 'update', id, fields });
    buzz(12);
    if (from !== to.section) say(`Moved to ${groupLabel(to.section, guide)}`);
  }
  const amount = (i) => formatAmount({ q: i.quantity == null ? null : Number(i.quantity), unit: i.unit });
  // While dragging: a line in the target section showing where the item will land.
  const withMark = (g) => {
    if (!dragging || dragging.section !== g.id) return g.items;
    const out = [];
    let k = 0;
    for (const i of g.items) {
      if (i.id !== dragging.id && k++ === dragging.index) out.push(MARK);
      out.push(i);
    }
    if (!out.includes(MARK)) out.push(MARK);
    return out;
  };
  const asText = (i) => `${amount(i)} ${i.name}`.trim();
  const from = (i) => (i.recipe_ids?.length ? i.recipe_ids.map((id) => titleOf[id]).filter(Boolean).join(', ') : 'Added by hand');
  const today = isoDate(new Date());
  const night = (i) => forNight(i, nights, today);

  return (
    <main class="main">
      <header class="row-head">
        <h1 class="title">Shopping list</h1>
        <span class="cap" style="margin-left:auto;display:flex;align-items:center;gap:4px">
          {offline ? <>Offline{queued.waiting ? ` · ${queued.waiting} to sync` : ''}</> : queued.waiting || !loaded ? 'Syncing…' : queued.refused ? 'Not all saved' : <><Icon name="check" size={14} stroke={2.6} />Synced</>}
        </span>
      </header>
      <HouseholdChip memberships={memberships} household={household} onOpen={() => { saveNowRef.current(); setSwitching(true); }} />
      {switching && <HouseholdSwitch memberships={memberships} current={household.id} userId={userId} onClose={() => setSwitching(false)} say={say} />}
      {offline && <p class="cap" style="margin:0;padding:8px 12px;border-radius:12px;background:var(--duck);color:var(--ink)">Can't connect right now. You can keep ticking: changes are saved on this phone and sync when you're back online.</p>}
      {queued.refused > 0 && (
        <div class="card" role="alert" style="padding:12px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px">
          <span style="flex:1;min-width:180px">{queued.refused === 1 ? "One change couldn't be saved" : `${queued.refused} changes couldn't be saved`}.</span>
          <button class="btn outline sm" onClick={load}>Try again</button>
          <button class="link" onClick={() => { dropRefused(); load(); }}>Undo {queued.refused === 1 ? 'it' : 'them'}</button>
        </div>
      )}

      <div class="seg" role="tablist">
        <button role="tab" aria-pressed={tab === 'buy' ? 'true' : 'false'} aria-selected={tab === 'buy'} onClick={() => setTab('buy')}>To buy · {toBuy.length - Object.keys(pending).length}</button>
        <button role="tab" aria-pressed={tab === 'bought' ? 'true' : 'false'} aria-selected={tab === 'bought'} onClick={() => setTab('bought')}>Bought</button>
      </div>

      {tab === 'buy' ? (
        <>
          <form onSubmit={add} style="display:flex;gap:8px">
            <label class="sr" for="add">Add an item</label>
            <input id="add" class="field" placeholder="Add an item, e.g. 2 L milk" value={text} onInput={(e) => setText(e.currentTarget.value)} />
            <button class="icon-btn" aria-label="Add item" style="width:48px;height:48px;background:var(--raised);box-shadow:var(--sh)" disabled={!text.trim()}><Icon name="plus" /></button>
          </form>
          {toBuy.length === 0 ? (
            cheer ? (
              <div class="empty">
                <img class="bounce" src={`${import.meta.env.BASE_URL}icons/pizza-mark.svg`} alt="" />
                <p style="margin:0;font:600 22px/28px var(--display)">All bought!</p>
                <p class="cap" style="margin:0;max-width:280px">Everything's ticked off. Find it under <strong>Bought</strong> if you need to put something back.</p>
              </div>
            ) : (
              <div class="empty">
                <img src={`${import.meta.env.BASE_URL}icons/pizza-mark.svg`} alt="" />
                <p style="margin:0;font-weight:700">Nothing to buy</p>
                <p class="cap" style="margin:0;max-width:280px">Add things above, or use <strong>Build list</strong> on the Week screen to add what this week's meals need.</p>
              </div>
            )
          ) : <div ref={listsRef} style="display:flex;flex-direction:column;gap:inherit">{[<div class="row-head" style="gap:8px;flex-wrap:wrap"><p class="cap" style="margin:0;flex:1;min-width:180px">Drag the dots to reorder or move an item. Tap it to edit.</p><button class="link" style="min-height:44px" onClick={() => setAisles(true)}>Aisle order</button></div>, ...groups.map((g) => (
            <section class={magic ? 'magic' : ''} data-section={g.id}>
              <h2 class="lbl">{g.label}</h2>
              <ul class="card shop">
                {withMark(g).map((i) => i === MARK ? <li class="drop-mark" aria-hidden="true" /> : (
                  <li key={i.id} data-id={i.id} class={`${pending[i.id] ? 'done' : ''}${leaving[i.id] ? ' leaving' : ''}${dragging?.id === i.id ? ' lifted' : ''}`}>
                    <button class="tickbox" role="checkbox" aria-checked={pending[i.id] ? 'true' : 'false'} aria-label={i.name} onClick={() => tick(i)}>{pending[i.id] && <Icon name="check" size={18} stroke={3} />}</button>
                    <button class="shop-text" onClick={() => { setEdit(i); setNote(i.buy_note || ''); setItemText(asText(i)); }} aria-label={`${i.name}${i.organic ? ', organic' : ''}. Edit`}>
                      <span class="nm">{i.name}{i.organic && <span class="chip organic"><Icon name="leaf" size={12} stroke={2.4} />Organic</span>}</span>
                      <span class="cap">{night(i) ? <strong class="for-night">{night(i)} · </strong> : null}{i.buy_note ? <strong style="color:var(--ink)">{i.buy_note} · </strong> : null}{from(i)}</span>
                    </button>
                    <span class="qty">{amount(i)}</span>
                    {!pending[i.id] && <span class="grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, i)}><Icon name="grip" size={20} /></span>}
                  </li>
                ))}
              </ul>
            </section>
          ))]}</div>}
          {dragging && (() => {
            const i = toBuy.find((x) => x.id === dragging.id);
            return i ? <div class="drag-ghost" aria-hidden="true" style={`top:${dragging.y - 72}px`}><span class="nm">{i.name}</span><span class="qty">{amount(i)}</span></div> : null;
          })()}
        </>
      ) : (
        <>
          <p class="cap" style="margin:0">Bought in the last 30 days. Tap <strong>Put back</strong> if you need it again.</p>
          {bought.length === 0 ? <p class="cap" style="text-align:center;padding:24px 0">Nothing bought yet.</p> : (
            <ul class="card shop">
              {bought.map((i) => (
                <li>
                  <span class="shop-text"><span class="nm" style="text-decoration:line-through;color:var(--muted)">{i.name}</span><span class="cap">{amount(i)}</span></span>
                  <button class="link" style="margin-left:auto" onClick={() => act({ type: 'update', id: i.id, fields: { archived_at: null } })}>Put back</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {snack && (
        <div class="toast undo" role="status" style="display:flex;align-items:center;gap:10px;padding:6px 8px 6px 16px">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" fill="none" stroke="var(--line)" stroke-width="3" /><circle class="ring" key={snack.at} cx="13" cy="13" r="10" fill="none" stroke="var(--beet)" stroke-width="3" stroke-dasharray="62.8" transform="rotate(-90 13 13)" stroke-linecap="round" /></svg>
          <span style="flex:1">{snack.removed ? <>{snack.item.name} removed</> : <>{cheer ? <strong>{toBuy.some((i) => !pending[i.id]) ? 'All done at Coles! ' : 'All done! '}</strong> : null}{snack.item.name} bought</>}</span>
          <button class="link" onClick={() => undo(snack.item)}>Undo</button>
        </div>
      )}

      {edit && (
        <div class="scrim" onClick={(e) => e.target === e.currentTarget && setEdit(null)}>
          <section class="sheet" role="dialog" aria-label={`Edit ${edit.name}`}>
            <div class="handle" />
            <div class="row-head"><h2 style="margin:0;font:600 22px/28px var(--display)">Edit item</h2><button class="icon-btn" style="margin-left:auto" aria-label="Close" onClick={() => setEdit(null)}><Icon name="close" /></button></div>
            <form style="display:flex;gap:8px;align-items:flex-end" onSubmit={(e) => { e.preventDefault(); saveItem(edit); e.currentTarget.querySelector('input').blur(); }}>
              <div style="flex:1">
                <label class="lbl" for="it">Item</label>
                <input id="it" class="field" value={itemText} placeholder="e.g. 2 L milk" enterkeyhint="done" onInput={(e) => setItemText(e.currentTarget.value)} onBlur={() => saveItem(edit)} />
              </div>
              {itemText.trim() !== asText(edit) && <button class="btn sm" style="height:48px" onPointerDown={(e) => e.preventDefault()}>Save</button>}
            </form>
            {edit.recipe_ids?.length ? <span class="cap" style="margin-top:-8px">For {from(edit)}{night(edit) ? ` (${night(edit).replace(/^For /, '')})` : ''}</span> : null}
            <span class="lbl" style="margin:0">Which part of the shop?</span>
            <div class="chips">
              {shopGroups.map((s) => (
                <button class="chipbtn" aria-pressed={sectionOf(edit) === s.id ? 'true' : 'false'} onClick={() => move(edit, s.id)}>{s.label}</button>
              ))}
            </div>
            <span class="cap">Remembered for next time, whoever adds it.</span>
            <div class="srow">
              <Icon name="leaf" /><span style="display:flex;flex-direction:column"><span>Buy organic</span><span class="cap">Remembered for next time</span></span>
              <button class="switch" role="switch" aria-checked={edit.organic ? 'true' : 'false'} aria-label="Buy organic" onClick={() => setPref(edit, { organic: !edit.organic })} />
            </div>
            <div>
              <label class="lbl" for="bn">Note for the shopper</label>
              <input id="bn" class="field" maxLength={60} placeholder="e.g. free-range, or a brand" value={note} onInput={(e) => setNote(e.currentTarget.value)}
                onBlur={() => (note.trim() || null) !== (edit.buy_note || null) && setPref(edit, { buy_note: note.trim() || null })} />
            </div>
            <button class="link" style="align-self:flex-start;padding:0" onClick={() => remove(edit)}>Remove from list</button>
          </section>
        </div>
      )}
      {aisles && <AisleOrder onClose={() => setAisles(false)} say={say} guide={guide} />}
    </main>
  );
}

const MARK = {};

// Keep anything typed after a comma or in brackets ('milk, light') as part of the name.
function nameOf(p) {
  return p.note ? `${p.name}, ${p.note}` : p.name;
}

export { SECTION_LABEL };
