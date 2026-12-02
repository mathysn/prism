import { FolderPlus, Upload } from "lucide-react";
import { type ReactNode, useId } from "react";
import { EmptyState } from "../../components/states/empty-state";
import { Button, type ButtonProps } from "../../components/ui/button";

/** Why each action is still disabled: creation comes with US-08, import with US-10. */
const IMPORT_SOON = "L'import arrive bientôt";
const CREATE_SOON = "La création de dossiers arrive bientôt";

function SoonButton({
  soon,
  children,
  ...props
}: { soon: string; children: ReactNode } & Omit<ButtonProps, "disabled">) {
  const id = useId();
  return (
    <span title={soon}>
      <Button disabled aria-describedby={id} {...props}>
        {children}
      </Button>
      <span id={id} className="sr-only">
        {soon}
      </span>
    </span>
  );
}

/** Empty folder: says so, and offers the two ways out (Importer, Nouveau dossier). */
export function FolderEmptyState({ isRoot }: { isRoot: boolean }) {
  return (
    <EmptyState
      icon={Upload}
      title={isRoot ? "Tu n'as encore rien importé" : "Ce dossier est vide"}
      text={
        isRoot
          ? "Importe des photos et des vidéos, ou crée un premier dossier pour commencer à ranger."
          : "Importe des photos et des vidéos, ou crée un sous-dossier pour commencer à ranger."
      }
      actions={
        <>
          <SoonButton variant="primary" soon={IMPORT_SOON}>
            <Upload aria-hidden="true" className="size-4" />
            Importer
          </SoonButton>
          <SoonButton soon={CREATE_SOON}>
            <FolderPlus aria-hidden="true" className="size-4" />
            Nouveau dossier
          </SoonButton>
        </>
      }
    />
  );
}
