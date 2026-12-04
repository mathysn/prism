import { FolderPlus, Upload } from "lucide-react";
import { EmptyState } from "../../components/states/empty-state";
import { Button } from "../../components/ui/button";

/** Empty folder: says so, and offers the two ways out (Importer, Nouveau dossier). */
export function FolderEmptyState({
  isRoot,
  onImport,
  onNewFolder,
}: {
  isRoot: boolean;
  onImport: () => void;
  onNewFolder: () => void;
}) {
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
          <Button variant="primary" onClick={onImport}>
            <Upload aria-hidden="true" className="size-4" />
            Importer
          </Button>
          <Button onClick={onNewFolder}>
            <FolderPlus aria-hidden="true" className="size-4" />
            Nouveau dossier
          </Button>
        </>
      }
    />
  );
}
