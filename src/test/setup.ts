import "@testing-library/jest-dom";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Newer Node versions ship their own (disabled) localStorage that hides jsdom's: use a simple in-memory one in tests
function memoryStorage(): Storage {
  let data: Record<string, string> = {};
  return {
    get length() { return Object.keys(data).length; },
    key: (i: number) => Object.keys(data)[i] ?? null,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = String(v); },
    removeItem: (k: string) => { delete data[k]; },
    clear: () => { data = {}; },
  };
}
for (const name of ["localStorage", "sessionStorage"] as const) {
  let works = false;
  try { window[name].setItem("__t", "1"); works = window[name].getItem("__t") === "1"; window[name].removeItem("__t"); } catch { /* broken */ }
  if (!works) {
    const s = memoryStorage();
    Object.defineProperty(window, name, { value: s, configurable: true });
    Object.defineProperty(globalThis, name, { value: s, configurable: true });
  }
}
