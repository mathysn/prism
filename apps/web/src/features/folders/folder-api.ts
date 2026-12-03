import { type FolderDetail, ROOT_FOLDER_ALIAS, folderDetailSchema } from "@prism/shared";
import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api-client";

/** Query keys of the folder views: `["folders", id]`, `id` may be `root`. */
export const folderKeys = {
  all: ["folders"] as const,
  detail: (id: string) => ["folders", id] as const,
};

/**
 * Prefix of the folder mutations (create, rename): the cache is refetched
 * only when the last of them settles, so no refetch erases a pending change.
 */
export const folderMutationKey = ["folders"] as const;

/** A folder, its breadcrumb and its sub-folders (GET /folders/:id). */
export function folderQueryOptions(id: string = ROOT_FOLDER_ALIAS) {
  return queryOptions({
    queryKey: folderKeys.detail(id),
    queryFn: ({ signal }): Promise<FolderDetail> =>
      apiFetch(`/folders/${encodeURIComponent(id)}`, { schema: folderDetailSchema, signal }),
  });
}
