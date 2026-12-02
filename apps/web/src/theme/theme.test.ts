import { describe, expect, it, vi } from "vitest";
import {
  THEME_STORAGE_KEY,
  createThemeController,
  parseThemePreference,
  resolveTheme,
} from "./theme";

function fakeEnvironment(stored: string | null, systemIsDark: boolean) {
  const values = new Map<string, string>();
  if (stored !== null) values.set(THEME_STORAGE_KEY, stored);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  let onChange: (() => void) | undefined;
  const media = {
    matches: systemIsDark,
    addEventListener: (_type: "change", listener: () => void) => {
      onChange = listener;
    },
    removeEventListener: () => {
      onChange = undefined;
    },
  };
  const root = { dataset: {} as DOMStringMap, style: {} as CSSStyleDeclaration, ownerDocument: {} };
  const setSystem = (dark: boolean) => {
    media.matches = dark;
    onChange?.();
  };
  return { values, storage, media, root: root as unknown as HTMLElement, setSystem };
}

describe("theme preference", () => {
  it("defaults to the system for unknown values", () => {
    expect(parseThemePreference(null)).toBe("system");
    expect(parseThemePreference("sepia")).toBe("system");
    expect(parseThemePreference("dark")).toBe("dark");
  });

  it("resolves the system preference from the media query", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("createThemeController", () => {
  it("follows the system by default, live", () => {
    const env = fakeEnvironment(null, false);
    const controller = createThemeController(env);
    expect(env.root.dataset.theme).toBe("light");
    const listener = vi.fn();
    controller.subscribe(listener);
    env.setSystem(true);
    expect(env.root.dataset.theme).toBe("dark");
    expect(listener).toHaveBeenCalled();
  });

  it("applies and saves a manual choice, which then ignores the system", () => {
    const env = fakeEnvironment(null, false);
    const controller = createThemeController(env);
    controller.setPreference("dark");
    expect(env.root.dataset.theme).toBe("dark");
    expect(env.values.get(THEME_STORAGE_KEY)).toBe("dark");
    env.setSystem(false);
    expect(env.root.dataset.theme).toBe("dark");

    controller.setPreference("system");
    expect(env.values.has(THEME_STORAGE_KEY)).toBe(false);
    expect(env.root.dataset.theme).toBe("light");
  });

  it("restores the saved choice", () => {
    const env = fakeEnvironment("light", true);
    const controller = createThemeController(env);
    expect(controller.getPreference()).toBe("light");
    expect(env.root.dataset.theme).toBe("light");
  });

  it("still works when storage throws", () => {
    const env = fakeEnvironment(null, true);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    const controller = createThemeController({ ...env, storage: broken });
    expect(env.root.dataset.theme).toBe("dark");
    controller.setPreference("light");
    expect(env.root.dataset.theme).toBe("light");
  });
});
