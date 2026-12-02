import { Folder } from "lucide-react";
import { NavLink } from "react-router";
import { AccountSheet } from "../features/auth/account-sheet";
import { cn } from "../lib/cn";
import { ImportFab } from "./import-button";

const tabClass =
  "flex min-h-11 flex-1 cursor-pointer flex-col items-center gap-[3px] rounded-md px-1 py-1.5 text-[10.5px] leading-none font-semibold text-muted";

/**
 * Verre TabBar, mobile only (< 768 px): Dossiers, Importer in the middle and
 * Plus (account, theme). Timeline and Recherche join it with their stories.
 */
export function TabBar() {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around gap-1 bg-glass-fill px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom,0px))] shadow-[inset_0_1px_0_var(--glass-line)] backdrop-blur-lg backdrop-saturate-150 md:hidden"
    >
      <NavLink
        to="/"
        end
        className={({ isActive }) => cn(tabClass, isActive && "text-accent-text")}
      >
        <Folder aria-hidden="true" className="size-[22px]" />
        Dossiers
      </NavLink>
      <ImportFab />
      <AccountSheet triggerClassName={tabClass} />
    </nav>
  );
}
