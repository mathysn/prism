export const themePreferences = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof themePreferences)[number];
export type Theme = "light" | "dark";

/** localStorage key, also read by the inline script of index.html (no flash on load). */
export const THEME_STORAGE_KEY = "prism.theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return themePreferences.find((preference) => preference === value) ?? "system";
}

export function resolveTheme(preference: ThemePreference, systemIsDark: boolean): Theme {
  if (preference === "system") return systemIsDark ? "dark" : "light";
  return preference;
}

type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface SystemThemeQuery {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
}

export interface ThemeEnvironment {
  root: HTMLElement;
  /** Null when storage is unavailable (blocked cookies, some private modes). */
  storage: ThemeStorage | null;
  /** The `(prefers-color-scheme: dark)` media query. */
  media: SystemThemeQuery;
}

export interface ThemeController {
  getPreference: () => ThemePreference;
  getTheme: () => Theme;
  setPreference: (preference: ThemePreference) => void;
  subscribe: (listener: () => void) => () => void;
  dispose: () => void;
}

function readStored(storage: ThemeStorage | null): ThemePreference {
  try {
    return parseThemePreference(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function writeStored(storage: ThemeStorage | null, preference: ThemePreference): void {
  try {
    if (preference === "system") storage?.removeItem(THEME_STORAGE_KEY);
    else storage?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The choice still applies to this tab.
  }
}

/** Keeps the browser chrome (mobile address bar, installed app) on the app background. */
function syncThemeColor(root: HTMLElement): void {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const background = view.getComputedStyle(root).getPropertyValue("--bg").trim();
  if (!background) return;
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = background;
  }
}

/**
 * Applies the theme to `<html data-theme>` (the tokens switch on it): the
 * system theme by default, or the light or dark choice saved from the user
 * menu. Follows system changes while the preference is "system".
 */
export function createThemeController({ root, storage, media }: ThemeEnvironment): ThemeController {
  let preference = readStored(storage);
  const listeners = new Set<() => void>();

  const getTheme = () => resolveTheme(preference, media.matches);

  const apply = () => {
    const theme = getTheme();
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    syncThemeColor(root);
    for (const listener of listeners) listener();
  };

  const onSystemChange = () => {
    if (preference === "system") apply();
  };

  media.addEventListener("change", onSystemChange);
  apply();

  return {
    getPreference: () => preference,
    getTheme,
    setPreference: (next) => {
      preference = next;
      writeStored(storage, next);
      apply();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      media.removeEventListener("change", onSystemChange);
      listeners.clear();
    },
  };
}

function browserStorage(): ThemeStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Controller for the page, bound to the document and localStorage. */
export function createBrowserThemeController(): ThemeController {
  return createThemeController({
    root: document.documentElement,
    storage: browserStorage(),
    media: window.matchMedia(DARK_QUERY),
  });
}
