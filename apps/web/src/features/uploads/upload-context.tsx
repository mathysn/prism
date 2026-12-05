import { ACCEPTED_FILE_TYPES } from "@prism/shared";
import {
  type ReactNode,
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { showToast } from "../../components/ui/toaster";
import type { ImportFile, UploadTarget } from "./upload-manager";
import { uploadManager } from "./upload-store";

/**
 * Where an import goes: the folder page on screen registers itself as the
 * target (`useUploadTarget`), and the Importer buttons, the drop zone and
 * the mobile Import sheet send files there.
 */

/**
 * Files (accepted list), a whole folder (desktop), or the photo library or
 * the camera (mobile sheet).
 */
export type PickKind = "files" | "folder" | "library" | "camera";

const ACCEPT: Record<Exclude<PickKind, "folder">, string> = {
  files: ACCEPTED_FILE_TYPES.join(","),
  library: "image/*,video/*",
  camera: "image/*,video/*",
};

interface UploadContextValue {
  target: UploadTarget | null;
  setTarget: (target: UploadTarget | null) => void;
  /** Opens the system file (or folder) picker; the chosen files go to the target. */
  pick: (kind?: PickKind) => void;
  /** Sends files (dropped or picked) to the target, those of a whole folder below it. */
  send: (files: readonly (File | ImportFile)[]) => void;
  /**
   * Opens the file (or folder) picker to resume interrupted uploads: the
   * chosen files go back to the folder they were being sent to (US-12).
   */
  resume: (kind: "files" | "folder") => void;
  /** Mobile Import sheet (maquette M-Import). */
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

function plural(count: number, one: string, many: string) {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/** Picked again to resume: says what could not be matched. */
async function resumeFiles(files: readonly File[]) {
  if (files.length === 0) return;
  const { resumed, unmatched } = await uploadManager.resume(files);
  if (unmatched === 0) return;
  const reason = `${plural(unmatched, "fichier ne correspond", "fichiers ne correspondent")} à aucun envoi interrompu : rien n'a été envoyé pour ${unmatched > 1 ? "eux" : "lui"}.`;
  if (resumed === 0) showToast("error", "Aucun envoi repris", reason);
  else showToast("success", plural(resumed, "envoi repris", "envois repris"), reason);
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<UploadTarget | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  /** What the next pick is for: a new import, or resuming interrupted uploads. */
  const modeRef = useRef<"send" | "resume">("send");
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const send = useCallback((files: readonly (File | ImportFile)[]) => {
    const current = targetRef.current;
    if (!current || files.length === 0) return;
    void uploadManager.add(files, current);
  }, []);

  const pick = useCallback((kind: PickKind = "files") => {
    if (!targetRef.current) return;
    modeRef.current = "send";
    if (kind === "folder") {
      folderInputRef.current?.click();
      return;
    }
    const input = inputRef.current;
    if (!input) return;
    input.accept = ACCEPT[kind];
    if (kind === "camera") input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  }, []);

  const resume = useCallback((kind: "files" | "folder") => {
    modeRef.current = "resume";
    if (kind === "folder") {
      folderInputRef.current?.click();
      return;
    }
    const input = inputRef.current;
    if (!input) return;
    input.accept = ACCEPT.files;
    input.removeAttribute("capture");
    input.click();
  }, []);

  const received = useCallback(
    (files: File[]) => {
      if (modeRef.current === "resume") void resumeFiles(files);
      else send(files);
    },
    [send],
  );

  const value = useMemo(
    () => ({ target, setTarget, pick, send, resume, sheetOpen, setSheetOpen }),
    [target, pick, send, resume, sheetOpen],
  );

  return (
    <UploadContext value={value}>
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        data-testid="upload-input"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          // Lets the same file be picked again.
          event.currentTarget.value = "";
          received(files);
        }}
      />
      {/* Whole folder: each file comes with its `webkitRelativePath` (Japon/Kyoto/IMG.jpg). */}
      <input
        ref={(input) => {
          if (input) input.webkitdirectory = true;
          folderInputRef.current = input;
        }}
        type="file"
        multiple
        hidden
        data-testid="upload-folder-input"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          received(files);
        }}
      />
    </UploadContext>
  );
}

export function useUpload(): UploadContextValue {
  const value = use(UploadContext);
  if (!value) throw new Error("useUpload outside UploadProvider");
  return value;
}

/** Makes the page's folder the target of imports while the page is shown. */
export function useUploadTarget(target: UploadTarget | null): void {
  const { setTarget } = useUpload();
  const id = target?.id;
  const name = target?.name;
  useEffect(() => {
    if (id === undefined || name === undefined) return;
    setTarget({ id, name });
    return () => {
      setTarget(null);
    };
  }, [id, name, setTarget]);
}
