// Some browsers refuse storage (cookies blocked, some private or in-app browsers): just touching localStorage throws
// "The operation is insecure" and the app would show the crash screen. Give those visitors a stand-in that lasts
// until the page is closed, so they can still play. Imported first in main.jsx.
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

export function ensureStorage(win) {
  for (const name of ["localStorage", "sessionStorage"]) {
    let ok = false;
    try { ok = !!win[name]; if (ok) win[name].getItem("indiyatra"); } catch { ok = false; }
    if (ok) continue;
    try { Object.defineProperty(win, name, { value: memoryStorage(), configurable: true }); } catch { /* nothing more to do */ }
  }
}

if (typeof window !== "undefined") ensureStorage(window);
