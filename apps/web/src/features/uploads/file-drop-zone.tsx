import { Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { showToast } from "../../components/ui/toaster";
import { cn } from "../../lib/cn";
import { useUpload } from "./upload-context";

/** Whether a drag carries files from the computer (not text or a link). */
function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

/**
 * The dropped files, without folders: a whole folder is US-11. Read during
 * the drop event, after which the browser empties the data transfer.
 */
export function droppedFiles(data: DataTransfer): { files: File[]; skippedFolders: number } {
  const files: File[] = [];
  let skippedFolders = 0;
  const items = Array.from(data.items);
  if (items.length === 0) return { files: Array.from(data.files), skippedFolders };
  for (const item of items) {
    if (item.kind !== "file") continue;
    if (item.webkitGetAsEntry()?.isDirectory) {
      skippedFolders += 1;
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return { files, skippedFolders };
}

/**
 * Verre DropZone: while files from the computer are dragged over the window
 * on a folder page, a veil over the content names the target folder; the
 * drop imports them there. A drop outside a folder page is swallowed, so the
 * browser never leaves the app (and its uploads) to open the file.
 */
export function FileDropZone() {
  const { target, send } = useUpload();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let depth = 0;
    const reset = () => {
      depth = 0;
      setDragging(false);
    };
    const onEnter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      if (target) setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = target ? "copy" : "none";
    };
    const onLeave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      reset();
      if (!target || !event.dataTransfer) return;
      const { files, skippedFolders } = droppedFiles(event.dataTransfer);
      if (skippedFolders > 0) {
        showToast(
          "error",
          skippedFolders > 1 ? "Dossiers non importés" : "Dossier non importé",
          "L'import de dossiers entiers arrive bientôt : dépose les fichiers qu'ils contiennent.",
        );
      }
      send(files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", reset);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", reset);
    };
  }, [target, send]);

  if (!dragging || !target) return null;
  return (
    <div
      data-testid="drop-zone"
      className="pointer-events-none fixed inset-x-0 top-[52px] bottom-0 z-30 p-3.5 motion-safe:animate-[fade-in_150ms_var(--ease-verre)] md:top-[60px] md:left-16 lg:left-[248px]"
    >
      <div
        className={cn(
          "grid size-full place-items-center rounded-2xl border-2 border-dashed border-accent text-center",
          "bg-[color-mix(in_srgb,var(--accent-soft)_70%,transparent)] backdrop-blur-sm",
        )}
      >
        <div className="flex flex-col items-center gap-2 px-6 text-accent-text">
          <span className="grid size-14 place-items-center rounded-[18px] bg-accent-grad text-on-accent shadow-[var(--shadow-accent)] motion-safe:animate-[bob_1.6s_ease-in-out_infinite]">
            <Upload aria-hidden="true" className="size-[26px]" />
          </span>
          <p className="text-lg font-bold text-fg" role="status">
            Déposer dans « {target.name} »
          </p>
          <p className="text-[13.5px]">
            Photos et vidéos · JPEG, PNG, WebP, HEIC, GIF, MP4, MOV, MKV · 10 Go max par fichier
          </p>
        </div>
      </div>
    </div>
  );
}
