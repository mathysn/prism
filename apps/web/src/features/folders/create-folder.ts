import { type FolderDetail, type FolderSummary, folderSummarySchema } from "@prism/shared";
import {
  type MutationOptions,
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { showToast } from "../../components/ui/toaster";
import { apiFetch, errorMessage } from "../../lib/api-client";
import { folderKeys, folderMutationKey } from "./folder-api";
import {
  pendingFolder,
  pendingFolderId,
  withChild,
  withConfirmedChild,
  withoutChild,
} from "./folder-cache";

/** Key of the create mutations (under `folderMutationKey`). */
export const createFolderMutationKey = [...folderMutationKey, "create"] as const;

export interface CreateFolderVariables {
  /** Id of the parent folder (never the `root` alias). */
  parentId: string;
  /** Key of the parent's detail in the cache: its id, or `root`. */
  queryId: string;
  /** Name already normalized by `validateFolderName`. */
  name: string;
}

/** POST /folders: the new sub-folder, empty. */
export function createFolderRequest({ parentId, name }: CreateFolderVariables) {
  return apiFetch("/folders", {
    method: "POST",
    body: { parentId, name },
    schema: folderSummarySchema,
  });
}

/**
 * Creates a sub-folder with an optimistic update: the card appears at once
 * in natural order, is swapped for the real folder when the API answers, and
 * disappears with an error toast if the API refuses (409 name taken, 404
 * parent gone, network).
 */
export function createFolderMutationOptions(
  queryClient: QueryClient,
): MutationOptions<FolderSummary, Error, CreateFolderVariables, { pendingId: string }> {
  return {
    mutationKey: createFolderMutationKey,
    mutationFn: createFolderRequest,
    onMutate: async ({ parentId, queryId, name }) => {
      const key = folderKeys.detail(queryId);
      // A refetch landing now would erase the optimistic card.
      await queryClient.cancelQueries({ queryKey: key });
      const pendingId = pendingFolderId();
      queryClient.setQueryData<FolderDetail>(key, (detail) =>
        detail ? withChild(detail, pendingFolder(pendingId, parentId, name)) : detail,
      );
      return { pendingId };
    },
    onSuccess: (created, { queryId }, context) => {
      queryClient.setQueryData<FolderDetail>(folderKeys.detail(queryId), (detail) =>
        detail ? withConfirmedChild(detail, context.pendingId, created) : detail,
      );
    },
    onError: (error, { queryId, name }, context) => {
      if (context) {
        queryClient.setQueryData<FolderDetail>(folderKeys.detail(queryId), (detail) =>
          detail ? withoutChild(detail, context.pendingId) : detail,
        );
      }
      showToast("error", `Impossible de créer « ${name} »`, errorMessage(error));
    },
    onSettled: async () => {
      // Refetch once the last folder change settles: an earlier refetch would
      // drop the cards still pending. The grandparent's counts change too.
      if (queryClient.isMutating({ mutationKey: folderMutationKey }) === 1) {
        await queryClient.invalidateQueries({ queryKey: folderKeys.all });
      }
    },
  };
}

/** `createFolderMutationOptions` bound to the app's query client. */
export function useCreateFolder() {
  return useMutation(createFolderMutationOptions(useQueryClient()));
}
