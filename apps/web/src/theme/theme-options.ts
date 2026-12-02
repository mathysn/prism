import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import type { ThemePreference } from "./theme";

/** Theme choices of the account menu, in display order. */
export const themeOptions: readonly { value: ThemePreference; label: string; icon: LucideIcon }[] =
  [
    { value: "system", label: "Système", icon: Monitor },
    { value: "light", label: "Clair", icon: Sun },
    { value: "dark", label: "Sombre", icon: Moon },
  ];
