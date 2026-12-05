import { Camera, Folder, Image, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Sheet, SheetContent } from "../../components/ui/sheet";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { InterruptedUploads } from "./interrupted-uploads";
import { type PickKind, useUpload } from "./upload-context";
import { LaterButton, UploadHeader, UploadList, UploadRing } from "./upload-panel";
import { uploadManager, useUploads } from "./upload-store";

const sources: { kind: PickKind; label: string; icon: LucideIcon }[] = [
  { kind: "library", label: "Photos", icon: Image },
  { kind: "camera", label: "Appareil", icon: Camera },
  { kind: "files", label: "Fichiers", icon: Folder },
];

/**
 * Mobile import (maquette M-Import): a Sheet opened by the Importer button
 * of the TabBar, with three sources (photo library, camera, files) and the
 * files being sent, then those a closed tab left unfinished (US-12).
 * Closing it does not stop the import.
 */
export function ImportSheet() {
  const { target, pick, sheetOpen, setSheetOpen } = useUpload();
  const snapshot = useUploads();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const hasItems = snapshot.items.length > 0;
  const showInterrupted = snapshot.interrupted.length > 0 && !snapshot.interruptedHidden;

  return (
    <Sheet open={sheetOpen && !isDesktop} onOpenChange={setSheetOpen}>
      <SheetContent title={target ? `Importer dans ${target.name}` : "Import"}>
        <div className="flex flex-col gap-3">
          {target ? (
            <div className="grid grid-cols-3 gap-2">
              {sources.map(({ kind, label, icon: Icon }) => (
                <Button
                  key={kind}
                  className="h-[72px] flex-col gap-1.5"
                  onClick={() => {
                    pick(kind);
                  }}
                >
                  <Icon aria-hidden="true" className="size-[22px]" />
                  {label}
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Ouvre un dossier pour y importer des fichiers.</p>
          )}
          {hasItems ? (
            <section aria-label="Import en cours" className="flex flex-col">
              <UploadHeader snapshot={snapshot}>
                {snapshot.summary.pending === 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      uploadManager.clear();
                    }}
                  >
                    Vider
                  </Button>
                ) : null}
              </UploadHeader>
              <UploadList items={snapshot.items} className="-mx-2" />
            </section>
          ) : null}
          {showInterrupted ? (
            <InterruptedUploads
              uploads={snapshot.interrupted}
              allowFolder={false}
              className="-mx-3.5"
            >
              <LaterButton />
            </InterruptedUploads>
          ) : null}
          <p className="text-[12.5px] text-muted">
            L'import continue pendant que tu navigues dans tes dossiers.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const PILL_CLASS =
  "fixed right-4 bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-40 flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-glass-fill py-1 pr-4 pl-1 font-mono text-xs font-semibold tabular-nums shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150";

/**
 * Mobile, Sheet closed while files are in the list: a pill above the TabBar
 * with the progress ("17 / 40"), which opens the Sheet again. With only
 * interrupted files, the pill offers to resume them.
 */
export function UploadPill() {
  const { sheetOpen, setSheetOpen } = useUpload();
  const { items, summary, interrupted, interruptedHidden } = useUploads();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  if (sheetOpen || isDesktop) return null;
  if (items.length === 0) {
    if (interrupted.length === 0 || interruptedHidden) return null;
    const count = String(interrupted.length);
    return (
      <button
        type="button"
        aria-label={`${count} ${interrupted.length > 1 ? "envois interrompus" : "envoi interrompu"}. Reprendre`}
        onClick={() => {
          setSheetOpen(true);
        }}
        className={PILL_CLASS}
      >
        <span
          aria-hidden="true"
          className="grid size-10 flex-none place-items-center rounded-full bg-tint-2 text-accent-text"
        >
          <RotateCcw className="size-[18px]" />
        </span>
        <span aria-hidden="true" className="font-sans text-[13px]">
          Reprendre {count}
        </span>
      </button>
    );
  }
  const count = `${String(summary.done)} / ${String(summary.total)}`;
  return (
    <button
      type="button"
      aria-label={`Import : ${count} fichiers envoyés. Afficher le détail`}
      onClick={() => {
        setSheetOpen(true);
      }}
      className={PILL_CLASS}
    >
      <UploadRing fraction={summary.fraction} label="Progression de l'import" />
      <span aria-hidden="true">{count}</span>
    </button>
  );
}
