import type { BreadcrumbItem } from "@prism/shared";
import type { LucideIcon } from "lucide-react";
import { type FocusEvent, type SubmitEvent, useId, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogActions, DialogContent } from "../../components/ui/dialog";
import { Kbd } from "../../components/ui/kbd";
import { Sheet, SheetContent } from "../../components/ui/sheet";
import { TextField } from "../../components/ui/text-field";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { ROOT_LABEL } from "./folder-format";

/** Result of checking a typed folder name before sending it. */
export type FolderNameCheck = { ok: true; name: string } | { ok: false; error: string };

/**
 * Where a folder sits, for the dialogs' context: "Dans Vacances › 2025 › Japon"
 * for the path root → `folder`, both included; the root is implied once deeper,
 * as in the maquette, and named Mes photos alone.
 */
export function locationLabel(path: BreadcrumbItem[]): string {
  const names = path.map((item, index) => (index === 0 ? ROOT_LABEL : item.name));
  return `Dans ${(names.length > 1 ? names.slice(1) : names).join(" › ")}`;
}

interface FolderNameFormProps {
  initialName: string;
  submitLabel: string;
  check: (value: string) => FolderNameCheck;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** The name field and the two actions; Enter submits, Escape cancels (Dialog or Sheet). */
function FolderNameForm({
  initialName,
  submitLabel,
  check,
  onSubmit,
  onCancel,
}: FolderNameFormProps) {
  const [value, setValue] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const selected = useRef(false);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = check(value);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSubmit(result.name);
  }

  // A rename starts with the whole current name selected, ready to be replaced.
  function selectOnce(event: FocusEvent<HTMLInputElement>) {
    if (selected.current || initialName === "") return;
    selected.current = true;
    event.currentTarget.select();
  }

  return (
    <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label="Nom"
        name="name"
        value={value}
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="done"
        // Opened on purpose, so the field takes the focus (Dialog and Sheet).
        autoFocus
        onFocus={selectOnce}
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
          {submitLabel}
          <Kbd className="bg-black/16 text-inherit shadow-none">↵</Kbd>
        </Button>
      </DialogActions>
    </form>
  );
}

export interface FolderNameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Where the folder is: `locationLabel` of its parent. */
  context: string;
  icon: LucideIcon;
  /** Name in the field when it opens: empty to create, the current one to rename. */
  initialName: string;
  /** Primary action, naming what it does ("Créer", "Renommer"). */
  submitLabel: string;
  check: (value: string) => FolderNameCheck;
  /** Called with the checked, normalized name; the dialog then closes. */
  onSubmit: (name: string) => void;
  /** Where the focus goes once closed; by default back to what opened it. */
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Dialog to name a folder (maquette D-NouveauDossier): a Dialog on desktop
 * and tablet, a Sheet with the field on top on mobile (Verre Dialog guide).
 * Used to create and to rename.
 */
export function FolderNameDialog({
  open,
  onOpenChange,
  title,
  context,
  icon,
  initialName,
  submitLabel,
  check,
  onSubmit,
  onCloseAutoFocus,
}: FolderNameDialogProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const close = () => {
    onOpenChange(false);
  };
  const form = (
    <FolderNameForm
      initialName={initialName}
      submitLabel={submitLabel}
      check={check}
      onCancel={close}
      onSubmit={(name) => {
        onSubmit(name);
        close();
      }}
    />
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          title={title}
          description={context}
          icon={icon}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {form}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={title} description={context} onCloseAutoFocus={onCloseAutoFocus}>
        {form}
      </SheetContent>
    </Sheet>
  );
}
