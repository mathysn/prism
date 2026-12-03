import type { FolderSummary } from "@prism/shared";
import { Ellipsis, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Kbd } from "../../components/ui/kbd";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { contentsLabel } from "./folder-format";

/** Shortcut of Renommer on a focused card (Verre Menu guide). */
export const RENAME_KEY = "F2";

/** Actions of a folder card. Only Renommer for now; Déplacer, Partager, Corbeille join with their stories. */
export interface FolderCardActions {
  onRename: () => void;
}

const sheetItemClass =
  "flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-left text-[15px] font-medium text-fg outline-none hover:bg-tint-2 focus-visible:bg-tint-2 [&_svg]:size-5 [&_svg]:text-muted";

/**
 * The "more" button in the card's top-right corner. On a computer it shows on
 * hover or focus and opens a Verre Menu; on touch screens it stays visible
 * (44 px target) and, on mobile, opens a Sheet (Menu guide). It is out of the
 * tab order: from the keyboard, F2 renames the focused card and Maj+F10 or
 * the menu key opens the context menu.
 */
export function FolderCardMenu({
  folder,
  actions,
}: {
  folder: FolderSummary;
  actions: FolderCardActions;
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [open, setOpen] = useState(false);
  // The rename dialog takes the focus: do not give it back to this button.
  const handingOver = useRef(false);
  const label = `Actions de ${folder.name}`;

  function rename() {
    handingOver.current = true;
    setOpen(false);
    actions.onRename();
  }

  function keepFocusForDialog(event: Event) {
    if (handingOver.current) {
      event.preventDefault();
      handingOver.current = false;
    }
  }

  const trigger = (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      className={cn(
        "absolute top-0.5 right-0.5 z-10 grid size-11 cursor-pointer place-items-center rounded-lg text-fg outline-none",
        "transition-opacity duration-150 ease-verre",
        // A mouse shows it on hover or focus of the card; touch screens always.
        "pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 data-[state=open]:opacity-100",
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-[30px] place-items-center rounded-[9px] bg-glass-fill shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-sm)] backdrop-blur-sm"
      >
        <Ellipsis className="size-4" />
      </span>
    </button>
  );

  if (isDesktop) {
    return (
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <Tooltip label="Actions">
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent align="end" sideOffset={4} onCloseAutoFocus={keepFocusForDialog}>
          <DropdownMenuItem onSelect={rename}>
            <Pencil aria-hidden="true" />
            Renommer
            <Kbd className="ml-auto">{RENAME_KEY}</Kbd>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        title={folder.name}
        description={contentsLabel(folder)}
        onCloseAutoFocus={keepFocusForDialog}
      >
        <div className="-mx-1.5 flex flex-col">
          <button type="button" className={sheetItemClass} onClick={rename}>
            <Pencil aria-hidden="true" />
            Renommer
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
