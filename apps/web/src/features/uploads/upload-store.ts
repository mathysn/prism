import { useSyncExternalStore } from "react";
import { UploadManager, type UploadSnapshot } from "./upload-manager";

/** The uploads of the tab, shared by the drop zone, the buttons and the panel. */
export const uploadManager = new UploadManager(async (events) => {
  const { createUppyEngine } = await import("./uppy-engine");
  return createUppyEngine(events);
});

export function useUploads(): UploadSnapshot {
  return useSyncExternalStore(
    uploadManager.subscribe,
    uploadManager.getSnapshot,
    uploadManager.getSnapshot,
  );
}
