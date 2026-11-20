import { MemoryStorage, type Storage } from "./core/index.js";

/** localStorage when available (private modes and sandboxed iframes may throw), memory otherwise. */
export function browserStorage(): Storage {
  try {
    const probe = "__pf_probe__";
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
  } catch {
    return new MemoryStorage();
  }
  return {
    async get(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    async set(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // quota exceeded: the in-memory queue continues
      }
    },
    async remove(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore
      }
    },
  };
}
