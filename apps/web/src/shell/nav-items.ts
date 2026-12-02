import { House, type LucideIcon } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Pages where the item is current; defaults to `to` alone. */
  isCurrent?: (pathname: string) => boolean;
}

/** Mes photos covers the root (`/`) and every folder (`/f/:id`). */
export function isFolderPath(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/f/");
}

/**
 * Global destinations of the sidebar. Timeline, Carte, Recherche, Liens
 * partagés, Doublons and Corbeille join the list with their stories.
 */
export const navItems: readonly NavItem[] = [
  { to: "/", label: "Mes photos", icon: House, isCurrent: isFolderPath },
];
