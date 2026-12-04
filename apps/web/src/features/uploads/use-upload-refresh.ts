import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { folderKeys, folderMutationKey } from "../folders/folder-api";
import { mediaKeys } from "../media/media-api";
import { uploadManager } from "./upload-store";

/** Uploads ending close together refresh the views once. */
const REFRESH_DELAY_MS = 400;

/**
 * Each finished upload refreshes its folder's media (the new tile and its
 * status) and the folder counts. The folder views are left alone while a
 * folder is being created or renamed: that mutation refetches when it ends.
 */
export function useUploadRefresh(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const folders = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      for (const folderId of folders) {
        void queryClient.invalidateQueries({ queryKey: mediaKeys.folder(folderId) });
      }
      folders.clear();
      if (queryClient.isMutating({ mutationKey: folderMutationKey }) === 0) {
        void queryClient.invalidateQueries({ queryKey: folderKeys.all });
      }
    };
    const unsubscribe = uploadManager.onUploaded((folderId) => {
      folders.add(folderId);
      timer ??= setTimeout(flush, REFRESH_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [queryClient]);
}
