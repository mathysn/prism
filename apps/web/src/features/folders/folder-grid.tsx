import type { FolderSummary } from "@prism/shared";
import { motion } from "motion/react";
import { isPendingFolderId } from "./folder-cache";
import { FolderCard } from "./folder-card";
import { useGridNavigation } from "./grid-navigation";

/**
 * Sub-folders of the current folder, in the order the API gives (natural
 * name order). 2 columns on mobile, 4 on tablets, 5 then 6 on desktop.
 * One card is in the tab order; the arrow keys move between cards, F2
 * renames the focused one.
 */
export function FolderGrid({
  folders,
  label,
  onRename,
}: {
  folders: FolderSummary[];
  label: string;
  /** Rename asked from a card (menu or F2). */
  onRename: (folder: FolderSummary) => void;
}) {
  const { onKeyDown, setActive, tabIndexOf } = useGridNavigation(folders.length);

  return (
    <ul
      aria-label={label}
      onKeyDown={onKeyDown}
      className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6"
    >
      {folders.map((folder, index) => (
        <motion.li
          key={folder.id}
          className="min-w-0"
          // A folder just created fades in at its place (200 ms, Verre curve).
          initial={isPendingFolderId(folder.id) ? { opacity: 0, scale: 0.96 } : false}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, ease: [0.3, 0.7, 0.2, 1] }}
        >
          <FolderCard
            folder={folder}
            tabIndex={tabIndexOf(index)}
            onFocus={() => {
              setActive(index);
            }}
            actions={{
              onRename: () => {
                onRename(folder);
              },
            }}
          />
        </motion.li>
      ))}
    </ul>
  );
}
