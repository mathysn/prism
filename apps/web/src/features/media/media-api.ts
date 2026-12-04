import { type MediaPage, mediaPageSchema } from "@prism/shared";
import { infiniteQueryOptions } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api-client";

/** Query keys of the media lists: `["media", folderId]` (a real id, never `root`). */
export const mediaKeys = {
  all: ["media"] as const,
  folder: (folderId: string) => ["media", folderId] as const,
};

/** A folder's media, newest first, page by page (GET /folders/:id/media). */
export function folderMediaQueryOptions(folderId: string) {
  return infiniteQueryOptions({
    queryKey: mediaKeys.folder(folderId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }): Promise<MediaPage> => {
      const query = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : "";
      return apiFetch(`/folders/${encodeURIComponent(folderId)}/media${query}`, {
        schema: mediaPageSchema,
        signal,
      });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
