import { type FolderDetail, validateFolderName } from "@prism/shared";
import { FolderPlus } from "lucide-react";
import { ROOT_LABEL } from "./folder-format";
import { type FolderNameCheck, FolderNameDialog, locationLabel } from "./folder-name-dialog";

/** Names of the parent's path for the dialog's context: "Dans Vacances › 2025 › Japon". */
export function creationContext(detail: FolderDetail): string {
  return locationLabel(detail.breadcrumb);
}

/** Name of a folder in messages: "Japon", or "Mes photos" for the root. */
export function folderLabel(folder: { parentId: string | null; name: string }): string {
  return folder.parentId === null ? ROOT_LABEL : folder.name;
}

/**
 * Checks a typed name before sending it: shared rules first, then the names
 * already in the parent (the API answers 409 for those anyway).
 */
export function checkNewFolderName(value: string, detail: FolderDetail): FolderNameCheck {
  const result = validateFolderName(value);
  if (!result.ok) return result;
  if (detail.children.some((child) => child.name === result.name)) {
    return {
      ok: false,
      error: `Un dossier « ${result.name} » existe déjà dans ${folderLabel(detail.folder)}.`,
    };
  }
  return result;
}

export interface NewFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder where the new one goes (current page). */
  detail: FolderDetail;
  onCreate: (name: string) => void;
}

/** "Nouveau dossier" (maquette D-NouveauDossier), in the current folder. */
export function NewFolderDialog({ open, onOpenChange, detail, onCreate }: NewFolderDialogProps) {
  return (
    <FolderNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nouveau dossier"
      context={creationContext(detail)}
      icon={FolderPlus}
      initialName=""
      submitLabel="Créer"
      check={(value) => checkNewFolderName(value, detail)}
      onSubmit={onCreate}
    />
  );
}
