export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

/** The part of localStorage the theme needs, so tests can use a plain object. */
export interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadTheme(storage: ThemeStorage): Theme {
  return storage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
}

export function saveTheme(storage: ThemeStorage, theme: Theme): void {
  storage.setItem(STORAGE_KEY, theme);
}

export function applyTheme(root: { dataset: DOMStringMap }, theme: Theme): void {
  root.dataset.theme = theme;
}
