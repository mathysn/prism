import type { FolderDetail } from "@prism/shared";
import { Ellipsis, FolderPlus, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { ROOT_LABEL, contentsLabel } from "./folder-format";

const itemClass =
  "flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-left text-[15px] font-medium text-fg outline-none hover:bg-tint-2 focus-visible:bg-tint-2 [&_svg]:size-5 [&_svg]:text-muted";

/**
 * "Actions du dossier" of the mobile top bar (maquette M-Actions): a Sheet
 * with the folder's name and counts, then its actions: Nouveau dossier and,
 * except for the root, Renommer. Importer ici, Partager… join with their stories.
 */
export function FolderActionsSheet({
  detail,
  onNewFolder,
  onRename,
}: {
  detail: FolderDetail;
  onNewFolder: () => void;
  /** Absent for the root, which cannot be renamed. */
  onRename?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  // The next Sheet takes the focus: do not give it back to the trigger.
  const handingOver = useRef(false);
  const title = detail.folder.parentId === null ? ROOT_LABEL : detail.folder.name;

  function handOver(action: () => void) {
    handingOver.current = true;
    setOpen(false);
    action();
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Actions du dossier"
        className="grid size-11 cursor-pointer place-items-center rounded-md text-muted hover:bg-tint-1 hover:text-fg"
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </SheetTrigger>
      <SheetContent
        title={title}
        description={contentsLabel(detail.folder)}
        onCloseAutoFocus={(event) => {
          if (handingOver.current) {
            event.preventDefault();
            handingOver.current = false;
          }
        }}
      >
        <div className="-mx-1.5 flex flex-col">
          <button
            type="button"
            className={itemClass}
            onClick={() => {
              handOver(onNewFolder);
            }}
          >
            <FolderPlus aria-hidden="true" />
            Nouveau dossier
          </button>
          {onRename ? (
            <button
              type="button"
              className={itemClass}
              onClick={() => {
                handOver(onRename);
              }}
            >
              <Pencil aria-hidden="true" />
              Renommer
            </button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
