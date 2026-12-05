import { useSyncExternalStore } from "react";
import { ResumeStore, terminateUpload, uploadEndpoint } from "./resume-store";
import { UploadManager, type UploadSnapshot } from "./upload-manager";

/** The uploads of the tab, shared by the drop zone, the buttons and the panel. */
export const uploadManager = new UploadManager(
  async (events) => {
    const { createUppyEngine } = await import("./uppy-engine");
    return createUppyEngine(events);
  },
  {
    resumeStore: new ResumeStore(
      typeof localStorage === "undefined" ? null : localStorage,
      uploadEndpoint,
    ),
    terminate: terminateUpload,
  },
);

// A closed (or reloaded) tab leaves its files to the next one at once.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    uploadManager.leave();
  });
}

export function useUploads(): UploadSnapshot {
  return useSyncExternalStore(
    uploadManager.subscribe,
    uploadManager.getSnapshot,
    uploadManager.getSnapshot,
  );
}
