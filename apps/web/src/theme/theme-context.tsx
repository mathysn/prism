import { type ReactNode, createContext, use, useSyncExternalStore } from "react";
import type { Theme, ThemeController, ThemePreference } from "./theme";

const ThemeContext = createContext<ThemeController | null>(null);

export function ThemeProvider({
  controller,
  children,
}: {
  controller: ThemeController;
  children: ReactNode;
}) {
  return <ThemeContext value={controller}>{children}</ThemeContext>;
}

export interface UseTheme {
  preference: ThemePreference;
  theme: Theme;
  setPreference: (preference: ThemePreference) => void;
}

/** The saved theme preference and the theme in effect. */
export function useTheme(): UseTheme {
  const controller = use(ThemeContext);
  if (!controller) throw new Error("useTheme must be used inside <ThemeProvider>");
  const preference = useSyncExternalStore(
    controller.subscribe,
    controller.getPreference,
    controller.getPreference,
  );
  const theme = useSyncExternalStore(
    controller.subscribe,
    controller.getTheme,
    controller.getTheme,
  );
  return { preference, theme, setPreference: controller.setPreference };
}
