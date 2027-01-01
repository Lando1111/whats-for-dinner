// Copies kept on this phone, so the app opens and works without reception.
export const read = (key, fallback = null) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
export const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
export const forget = (...keys) => { for (const key of keys) { try { localStorage.removeItem(key); } catch { /* blocked */ } } };

// Copies of what the server holds. Safe to throw away; the queue of unsent changes is not one of these.
export const COPIES = {
  members: 'wfd-members', recipes: 'wfd-recipes', weeks: 'wfd-weeks',
  items: 'wfd-shopping-cache', sections: 'wfd-shopping-sections', nights: 'wfd-shopping-nights'
};
