// Android's Back (and the browser's) closes the open pop-up first, and only then leaves the screen.
// Each open pop-up (a "layer") has its own step in the browser's history, which Back uses up. Closing a
// pop-up any other way takes its step away again.
import { useEffect, useRef } from 'preact/hooks';

const layers = []; // open pop-ups, oldest first
let page = 0; // how many pages into the app this one is, so the app's own back arrow knows if there's one before it
let leaving = null; // set while our own step back is under way
let waiting = []; // things to do once it has finished
let due = null;

const depth = () => history.state?.layers || 0;
const mark = (n) => ({ page, layers: n });
export const layersOpen = () => layers.length;
export const pageBefore = () => page > 0;

// Make the history match what's open. Runs a moment later, so one pop-up replacing another costs nothing.
function soon() { due ||= setTimeout(match, 0); }
function match() {
  due = null;
  if (leaving) return;
  const extra = depth() - layers.length;
  if (extra > 0) {
    leaving = setTimeout(left, 1000); // in case the browser never answers
    history.go(-extra);
  } else for (let n = depth() + 1; n <= layers.length; n++) history.pushState(mark(n), '');
}
function left() {
  clearTimeout(leaving);
  leaving = null;
  const todo = waiting; waiting = [];
  todo.forEach((fn) => fn());
  soon();
}
// Changing page while a step back is under way would undo one of them, so it waits its turn.
export function whenSettled(fn) { if (leaving) waiting.push(fn); else fn(); }

function closeTop() {
  const layer = layers[layers.length - 1];
  document.activeElement?.blur?.(); // text boxes in pop-ups save when you leave them
  if (layer.close() === false) return false; // it stays open, e.g. it went back a step
  const i = layers.indexOf(layer);
  if (i >= 0) layers.splice(i, 1);
  return true;
}

function arrived() {
  if (typeof history.state?.page !== 'number') { // a page we haven't been to yet
    page += 1;
    history.replaceState(mark(0), '');
    while (layers.length) if (!closeTop()) layers.pop();
    return;
  }
  page = history.state.page;
  if (leaving) return left();
  while (layers.length > depth()) if (!closeTop()) break;
  soon();
}

export function watchBack() {
  if (typeof history.state?.page === 'number') page = history.state.page; else history.replaceState(mark(0), '');
  addEventListener('popstate', arrived);
  addEventListener('hashchange', () => { if (typeof history.state?.page !== 'number') arrived(); });
  soon(); // after a reload, steps left by pop-ups that are gone
}

// In a pop-up: Back calls `close`. Return false from it to stay open.
export function useBack(close, open = true) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => latest.current() };
    layers.push(layer);
    soon();
    return () => {
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
      soon();
    };
  }, [open]);
}
