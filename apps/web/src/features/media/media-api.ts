import {
  type MediaPage,
  type MediaSort,
  SIGNED_URL_TTL_S,
  SIGNED_URL_WINDOW_S,
  mediaPageSchema,
} from "@prism/shared";
import { infiniteQueryOptions } from "@tanstack/react-query";
import { apiFetch } from "../../lib/api-client";

/**
 * Query keys of the media lists: `["media", folderId, sort]` (a real id, never
 * `root`). `folder(id)` matches the grid of a folder in every order.
 */
export const mediaKeys = {
  all: ["media"] as const,
  folder: (folderId: string) => ["media", folderId] as const,
  grid: (folderId: string, sort: MediaSort) => ["media", folderId, sort] as const,
};

/** Media per request: two screens of a wide grid. */
export const GRID_PAGE_SIZE = 120;

/**
 * Age after which the thumbnail URLs of a loaded page may have expired: they
 * are valid for at least TTL − window (10 min) after the API answered.
 */
export const THUMB_URLS_FRESH_MS = (SIGNED_URL_TTL_S - SIGNED_URL_WINDOW_S) * 1000 - 60_000;

/** A page of the grid, with the time it was fetched: its signed URLs expire. */
export type GridPage = MediaPage & { fetchedAt: number };

/** A folder's media in the order asked, page by page (GET /folders/:id/media). */
export function folderMediaQueryOptions(folderId: string, sort: MediaSort) {
  return infiniteQueryOptions({
    queryKey: mediaKeys.grid(folderId, sort),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }): Promise<GridPage> => {
      const query = new URLSearchParams({ sort, limit: String(GRID_PAGE_SIZE) });
      if (pageParam) query.set("cursor", pageParam);
      const page = await apiFetch(
        `/folders/${encodeURIComponent(folderId)}/media?${query.toString()}`,
        { schema: mediaPageSchema, signal },
      );
      return { ...page, fetchedAt: Date.now() };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
