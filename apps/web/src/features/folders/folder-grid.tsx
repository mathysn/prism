import type { FolderSummary } from "@prism/shared";
import { FolderCard } from "./folder-card";
import { useGridNavigation } from "./grid-navigation";

/**
 * Sub-folders of the current folder, in the order the API gives (natural
 * name order). 2 columns on mobile, 4 on tablets, 5 then 6 on desktop.
 * One card is in the tab order; the arrow keys move between cards.
 */
export function FolderGrid({ folders, label }: { folders: FolderSummary[]; label: string }) {
  const { onKeyDown, setActive, tabIndexOf } = useGridNavigation(folders.length);

  return (
    <ul
      aria-label={label}
      onKeyDown={onKeyDown}
      className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6"
    >
      {folders.map((folder, index) => (
        <li key={folder.id} className="min-w-0">
          <FolderCard
            folder={folder}
            tabIndex={tabIndexOf(index)}
            onFocus={() => {
              setActive(index);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
