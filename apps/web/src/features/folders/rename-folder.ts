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
import { withRenamedFolder } from "./folder-cache";

/** Key of the rename mutations (under `folderMutationKey`). */
export const renameFolderMutationKey = [...folderMutationKey, "rename"] as const;

export interface RenameFolderVariables {
  /** Id of the folder (never the root). */
  id: string;
  /** New name, already normalized by `validateFolderName`. */
  name: string;
  /** Name shown until now, put back if the API refuses. */
  previousName: string;
}

/** PATCH /folders/:id: the folder with its new name. */
export function renameFolderRequest({ id, name }: RenameFolderVariables) {
  return apiFetch(`/folders/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { name },
    schema: folderSummarySchema,
  });
}

/** Names folder `id` `name` in every folder view in the cache. */
function renameInCache(queryClient: QueryClient, id: string, name: string) {
  queryClient.setQueriesData<FolderDetail>({ queryKey: folderKeys.all }, (detail) =>
    detail ? withRenamedFolder(detail, id, name) : detail,
  );
}

/**
 * Renames a folder with an optimistic update: the new name shows at once on
 * its card (moved to its place in natural order), in the page title and in
 * the breadcrumbs of the cached folders below it. If the API refuses (409
 * name taken, 404, network), the old name comes back with an error toast.
 */
export function renameFolderMutationOptions(
  queryClient: QueryClient,
): MutationOptions<FolderSummary, Error, RenameFolderVariables> {
  return {
    mutationKey: renameFolderMutationKey,
    mutationFn: renameFolderRequest,
    onMutate: async ({ id, name }) => {
      // A refetch landing now would bring the old name back.
      await queryClient.cancelQueries({ queryKey: folderKeys.all });
      renameInCache(queryClient, id, name);
    },
    onSuccess: (renamed) => {
      renameInCache(queryClient, renamed.id, renamed.name);
    },
    onError: (error, { id, previousName }) => {
      renameInCache(queryClient, id, previousName);
      showToast("error", `Impossible de renommer « ${previousName} »`, errorMessage(error));
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: folderMutationKey }) === 1) {
        await queryClient.invalidateQueries({ queryKey: folderKeys.all });
      }
    },
  };
}

/** `renameFolderMutationOptions` bound to the app's query client. */
export function useRenameFolder() {
  return useMutation(renameFolderMutationOptions(useQueryClient()));
}
