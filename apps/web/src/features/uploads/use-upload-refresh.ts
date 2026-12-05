import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { folderKeys, folderMutationKey } from "../folders/folder-api";
import { mediaKeys } from "../media/media-api";
import { uploadManager } from "./upload-store";

/** Uploads ending close together refresh the views once. */
const REFRESH_DELAY_MS = 400;

/**
 * Each finished upload refreshes its folder's media (the new tile and its
 * status) and the folder counts; a file of a whole folder lands in a
 * sub-folder, so it refreshes every media list on screen. The sub-folders of
 * a whole folder show as soon as its first file starts. The folder views are
 * left alone while a folder is being created or renamed: that mutation
 * refetches when it ends.
 */
export function useUploadRefresh(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const folders = new Set<string>();
    let allMedia = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      if (allMedia) {
        void queryClient.invalidateQueries({ queryKey: mediaKeys.all });
      } else {
        for (const folderId of folders) {
          void queryClient.invalidateQueries({ queryKey: mediaKeys.folder(folderId) });
        }
      }
      folders.clear();
      allMedia = false;
      if (queryClient.isMutating({ mutationKey: folderMutationKey }) === 0) {
        void queryClient.invalidateQueries({ queryKey: folderKeys.all });
      }
    };
    const schedule = () => {
      timer ??= setTimeout(flush, REFRESH_DELAY_MS);
    };
    const offUploaded = uploadManager.onUploaded((folderId, nested) => {
      folders.add(folderId);
      if (nested) allMedia = true;
      schedule();
    });
    const offFolders = uploadManager.onFoldersCreated(schedule);
    return () => {
      offUploaded();
      offFolders();
      if (timer !== null) clearTimeout(timer);
    };
  }, [queryClient]);
}
