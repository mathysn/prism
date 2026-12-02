import type { FolderSummary } from "@prism/shared";
import { Folder } from "lucide-react";
import type { FocusEventHandler } from "react";
import { Link } from "react-router";
import { cn } from "../../lib/cn";
import { isPendingFolderId } from "./folder-cache";
import { cardCountLabel, contentsLabel, folderUrl } from "./folder-format";

export interface FolderCardProps {
  folder: FolderSummary;
  tabIndex?: number;
  onFocus?: FocusEventHandler<HTMLElement>;
  className?: string;
}

/**
 * Verre FolderCard. Until media have thumbnails (US-13, US-16) every card
 * uses the `--empty` look: a tinted square with the folder icon, the name and
 * the count under it. Hover lifts the card by 2 px. A folder still being
 * created (optimistic) is shown faded and does not open.
 */
export function FolderCard({ folder, tabIndex, onFocus, className }: FolderCardProps) {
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
  return (
    <Link
      to={folderUrl(folder.id)}
      data-grid-item=""
      tabIndex={tabIndex}
      onFocus={onFocus}
      aria-label={`${folder.name}, ${contentsLabel(folder).toLowerCase()}`}
      className={cn(
        "group relative block rounded-xl text-fg transition-transform duration-200 ease-verre hover:-translate-y-0.5",
        className,
      )}
    >
      {body}
    </Link>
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
