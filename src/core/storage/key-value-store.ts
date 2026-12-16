/**
 * Minimal synchronous key/value storage. `localStorage` in the app, an
 * in-memory map in tests. On iPhone, storage of an installed (home screen)
 * app is kept; a site only opened in Safari can be cleared after 7 days of
 * no use.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export const browserStore: KeyValueStore = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
};

export function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map(Object.entries(initial));
  return {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => void map.set(key, value),
  };
}
