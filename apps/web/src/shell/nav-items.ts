import { House, type LucideIcon } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Global destinations of the sidebar. Timeline, Carte, Recherche, Liens
 * partagés, Doublons and Corbeille join the list with their stories.
 */
export const navItems: readonly NavItem[] = [{ to: "/", label: "Mes photos", icon: House }];
