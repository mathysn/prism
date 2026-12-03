import type { FolderSummary } from "@prism/shared";
import { Folder, Pencil } from "lucide-react";
import type { FocusEventHandler, KeyboardEvent } from "react";
import { Link } from "react-router";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { Kbd } from "../../components/ui/kbd";
import { cn } from "../../lib/cn";
import { matchesHotkey } from "../../lib/use-hotkey";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { isPendingFolderId } from "./folder-cache";
import { type FolderCardActions, FolderCardMenu, RENAME_KEY } from "./folder-card-menu";
import { cardCountLabel, contentsLabel, folderUrl } from "./folder-format";

export interface FolderCardProps {
  folder: FolderSummary;
  tabIndex?: number;
  onFocus?: FocusEventHandler<HTMLElement>;
  /** Menu (right click, "more" button) and F2. */
  actions: FolderCardActions;
  className?: string;
}

/** The link of the card of folder `id` on the page (`data-folder-id`), if any. */
export function findFolderCard(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-folder-id="${CSS.escape(id)}"]`);
}

/**
 * Verre FolderCard. Until media have thumbnails (US-13, US-16) every card
 * uses the `--empty` look: a tinted square with the folder icon, the name and
 * the count under it. Hover lifts the card by 2 px. Right click (computer),
 * the "more" button and F2 give its actions. A folder still being created
 * (optimistic) is shown faded, does not open and has no actions.
 */
export function FolderCard({ folder, tabIndex, onFocus, actions, className }: FolderCardProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const body = <FolderCardBody folder={folder} />;
  // Being created: no page to open yet, so a plain card that says so.
  if (isPendingFolderId(folder.id)) {
    return (
      <div
        data-grid-item=""
        tabIndex={tabIndex}
        onFocus={onFocus}
        aria-busy="true"
        aria-label={`${folder.name}, création en cours`}
        className={cn("relative block rounded-xl text-fg opacity-70", className)}
      >
        {body}
      </div>
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    if (!matchesHotkey(event.nativeEvent, RENAME_KEY) || event.shiftKey) return;
    event.preventDefault();
    actions.onRename();
  }

  return (
    <div
      className={cn(
        "group relative rounded-xl transition-transform duration-200 ease-verre hover:-translate-y-0.5",
        className,
      )}
    >
      {/* Right click on a computer; on mobile the "more" button opens a Sheet. */}
      <ContextMenu modal={false}>
        <ContextMenuTrigger asChild disabled={!isDesktop}>
          <Link
            to={folderUrl(folder.id)}
            data-grid-item=""
            data-folder-id={folder.id}
            tabIndex={tabIndex}
            onFocus={onFocus}
            onKeyDown={onKeyDown}
            aria-label={`${folder.name}, ${contentsLabel(folder).toLowerCase()}`}
            aria-keyshortcuts={RENAME_KEY}
            className="block rounded-xl text-fg"
          >
            {body}
          </Link>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={actions.onRename}>
            <Pencil aria-hidden="true" />
            Renommer
            <Kbd className="ml-auto">{RENAME_KEY}</Kbd>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <FolderCardMenu folder={folder} actions={actions} />
    </div>
  );
}

function FolderCardBody({ folder }: { folder: FolderSummary }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="grid aspect-square place-items-center overflow-hidden rounded-xl bg-tint-1 text-muted shadow-[inset_0_0_0_1px_var(--glass-line)] transition-colors duration-200 group-hover:bg-tint-2"
      >
        <Folder className="mb-9 size-7 transition-transform duration-300 ease-verre group-hover:scale-105" />
      </span>
      <span
        aria-hidden="true"
        className="absolute inset-x-3 bottom-[11px] flex flex-col items-start gap-[5px]"
      >
        <span className="max-w-full truncate text-[15px] leading-[1.2] font-bold">
          {folder.name}
        </span>
        <span className="inline-flex items-center rounded-xs bg-tint-1 px-[9px] py-[5px] text-[11.5px] leading-none font-semibold whitespace-nowrap text-muted shadow-[inset_0_0_0_1px_var(--glass-line)]">
          {cardCountLabel(folder)}
        </span>
      </span>
    </>
  );
}
