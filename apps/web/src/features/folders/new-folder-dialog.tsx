import { type FolderDetail, validateFolderName } from "@prism/shared";
import { FolderPlus } from "lucide-react";
import { type SubmitEvent, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogActions, DialogContent } from "../../components/ui/dialog";
import { Kbd } from "../../components/ui/kbd";
import { Sheet, SheetContent } from "../../components/ui/sheet";
import { TextField } from "../../components/ui/text-field";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { ROOT_LABEL } from "./folder-format";

/** Names of the parent's path for the dialog's context: "Dans Vacances › 2025 › Japon". */
export function creationContext(detail: FolderDetail): string {
  const names = detail.breadcrumb.map((item, index) => (index === 0 ? ROOT_LABEL : item.name));
  // The root is implied once deeper, as in the maquette.
  return `Dans ${(names.length > 1 ? names.slice(1) : names).join(" › ")}`;
}

/** Name of the parent in messages: "Japon", or "Mes photos" for the root. */
function parentLabel(detail: FolderDetail): string {
  return detail.folder.parentId === null ? ROOT_LABEL : detail.folder.name;
}

/**
 * Checks a typed name before sending it: shared rules first, then the names
 * already in the parent (the API answers 409 for those anyway).
 */
export function checkNewFolderName(
  value: string,
  detail: FolderDetail,
): { ok: true; name: string } | { ok: false; error: string } {
  const result = validateFolderName(value);
  if (!result.ok) return result;
  if (detail.children.some((child) => child.name === result.name)) {
    return {
      ok: false,
      error: `Un dossier « ${result.name} » existe déjà dans ${parentLabel(detail)}.`,
    };
  }
  return result;
}

interface NewFolderFormProps {
  detail: FolderDetail;
  onCreate: (name: string) => void;
  onCancel: () => void;
}

/** The name field and the two actions; Enter creates, Escape cancels (Dialog or Sheet). */
function NewFolderForm({ detail, onCreate, onCancel }: NewFolderFormProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const formId = useId();

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = checkNewFolderName(value, detail);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onCreate(result.name);
  }

  return (
    <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        label="Nom"
        name="name"
        value={value}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="done"
        // Opened on purpose, so the field takes the focus (Dialog and Sheet).
        autoFocus
        onChange={(event) => {
          setValue(event.target.value);
          // Validation runs on submit, never while typing: a fix clears the message.
          setError(null);
        }}
        hint="Le nom doit être unique dans ce dossier."
        error={error}
      />
      <DialogActions className="max-md:grid max-md:grid-cols-2">
        <Button variant="ghost" onClick={onCancel} className="max-md:h-11">
          Annuler
          <Kbd>Échap</Kbd>
        </Button>
        <Button type="submit" variant="primary" className="max-md:h-11">
          Créer
          <Kbd className="bg-black/16 text-inherit shadow-none">↵</Kbd>
        </Button>
      </DialogActions>
    </form>
  );
}

export interface NewFolderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folder where the new one goes (current page). */
  detail: FolderDetail;
  onCreate: (name: string) => void;
}

/**
 * "Nouveau dossier" (maquette D-NouveauDossier): a Dialog on desktop and
 * tablet, a Sheet with the field on top on mobile (Verre Dialog guide).
 */
export function NewFolderDialog({ open, onOpenChange, detail, onCreate }: NewFolderDialogProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const context = creationContext(detail);
  const close = () => {
    onOpenChange(false);
  };
  const form = (
    <NewFolderForm
      detail={detail}
      onCancel={close}
      onCreate={(name) => {
        onCreate(name);
        close();
      }}
    />
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent title="Nouveau dossier" description={context} icon={FolderPlus}>
          {form}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Nouveau dossier" description={context}>
        {form}
      </SheetContent>
    </Sheet>
  );
}
