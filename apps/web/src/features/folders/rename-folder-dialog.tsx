import {
  type BreadcrumbItem,
  type FolderDetail,
  type FolderSummary,
  validateFolderName,
} from "@prism/shared";
import { Pencil } from "lucide-react";
import { ROOT_LABEL } from "./folder-format";
import { type FolderNameCheck, FolderNameDialog, locationLabel } from "./folder-name-dialog";

/** The folder to rename and what the dialog needs to know of its parent. */
export interface RenameTarget {
  folder: Pick<FolderSummary, "id" | "name">;
  /** The parent's path from the root, both included. */
  parentPath: BreadcrumbItem[];
  /** Names of the other folders of the parent, or null when they are not loaded. */
  siblingNames: string[] | null;
}

/** A sub-folder card of the page `detail`. */
export function renameTargetOfChild(detail: FolderDetail, child: FolderSummary): RenameTarget {
  return {
    folder: { id: child.id, name: child.name },
    parentPath: detail.breadcrumb,
    siblingNames: detail.children.filter((other) => other.id !== child.id).map((c) => c.name),
  };
}

/**
 * The folder of the page itself, null for the root (never renamed). Its
 * siblings are known only if the parent's page is in the cache.
 */
export function renameTargetOfPage(
  detail: FolderDetail,
  parent: FolderDetail | undefined,
): RenameTarget | null {
  const { folder } = detail;
  if (folder.parentId === null) return null;
  return {
    folder: { id: folder.id, name: folder.name },
    parentPath: detail.breadcrumb.slice(0, -1),
    siblingNames: parent
      ? parent.children.filter((other) => other.id !== folder.id).map((c) => c.name)
      : null,
  };
}

function parentLabel(target: RenameTarget): string {
  const parent = target.parentPath.at(-1);
  return !parent || target.parentPath.length === 1 ? ROOT_LABEL : parent.name;
}

/**
 * Same checks as the creation: shared rules, then the names of the other
 * folders of the parent (the API answers 409 for those anyway). The current
 * name is accepted; the caller then sends nothing.
 */
export function checkRenamedFolderName(value: string, target: RenameTarget): FolderNameCheck {
  const result = validateFolderName(value);
  if (!result.ok) return result;
  if (target.siblingNames?.includes(result.name)) {
    return {
      ok: false,
      error: `Un dossier « ${result.name} » existe déjà dans ${parentLabel(target)}.`,
    };
  }
  return result;
}

export interface RenameFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Kept while the dialog closes, so its content does not vanish mid-animation. */
  target: RenameTarget | null;
  /** Called with a checked name different from the current one. */
  onRename: (target: RenameTarget, name: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/** "Renommer le dossier": the field starts with the current name, selected. */
export function RenameFolderDialog({
  open,
  onOpenChange,
  target,
  onRename,
  onCloseAutoFocus,
}: RenameFolderDialogProps) {
  if (!target) return null;
  return (
    <FolderNameDialog
      // A new target starts a fresh form (name, error, selection).
      key={target.folder.id}
      open={open}
      onOpenChange={onOpenChange}
      title="Renommer le dossier"
      context={locationLabel(target.parentPath)}
      icon={Pencil}
      initialName={target.folder.name}
      submitLabel="Renommer"
      check={(value) => checkRenamedFolderName(value, target)}
      onSubmit={(name) => {
        if (name !== target.folder.name) onRename(target, name);
      }}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
