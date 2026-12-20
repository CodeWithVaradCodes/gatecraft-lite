// storage.js — tiny wrapper around a global localStorage (e.g., window.localStorage).
// All access is wrapped in try/catch; load returns null on any failure.

export function createStorage(globalObj) {
  return {
    load(key) {
      try {
        const s = globalObj.localStorage.getItem(key);
        if (!s) return null;
        return JSON.parse(s);
      } catch {
        return null;
      }
    },
    save(key, value) {
      try {
        globalObj.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // ignore storage failures (quota, private mode, unavailable API)
      }
    }
  };
}
