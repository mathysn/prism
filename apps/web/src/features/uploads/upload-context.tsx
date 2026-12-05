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
  /** Mobile Import sheet (maquette M-Import). */
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

export function UploadProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<UploadTarget | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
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

  const value = useMemo(
    () => ({ target, setTarget, pick, send, sheetOpen, setSheetOpen }),
    [target, pick, send, sheetOpen],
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
          send(files);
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
          send(files);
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
