import {
  type Media,
  type MediaPage,
  type MediaStatus,
  PROCESSING_PATH,
  type ProcessingSummary,
  mediaRetryPath,
  mediaSchema,
  processingSummarySchema,
} from "@prism/shared";
import {
  type InfiniteData,
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { showToast } from "../../components/ui/toaster";
import { apiFetch, errorMessage } from "../../lib/api-client";
import { mediaKeys } from "../media/media-api";
import { progressStore } from "./progress-store";

export const processingKeys = {
  summary: ["processing"] as const,
};

/** The « Traitements » panel: what waits, runs or failed (GET /media/processing). */
export function processingSummaryQueryOptions() {
  return queryOptions({
    queryKey: processingKeys.summary,
    queryFn: ({ signal }): Promise<ProcessingSummary> =>
      apiFetch(PROCESSING_PATH, { schema: processingSummarySchema, signal }),
  });
}

type MediaPages = InfiniteData<MediaPage, string | null>;

/**
 * Sets the status of a media in its folder's grid, if loaded. Returns false
 * when the media is not there (a new upload from another tab, another page).
 */
export function setMediaStatus(
  queryClient: QueryClient,
  {
    mediaId,
    folderId,
    status,
    error,
  }: {
    mediaId: string;
    folderId: string;
    status: MediaStatus;
    error: string | null;
  },
): boolean {
  let found = false;
  // The folder's grid in every order loaded (by date, by name).
  queryClient.setQueriesData<MediaPages>({ queryKey: mediaKeys.folder(folderId) }, (data) => {
    if (!data) return data;
    let inThisOrder = false as boolean;
    const pages = data.pages.map((page) => {
      if (!page.items.some((item) => item.id === mediaId)) return page;
      found = true;
      inThisOrder = true;
      return {
        ...page,
        items: page.items.map((item): Media =>
          item.id === mediaId ? { ...item, status, error } : item,
        ),
      };
    });
    return inThisOrder ? { ...data, pages } : data;
  });
  return found;
}

/** Status of a media in its folder's grid, if loaded. */
export function mediaStatusOf(
  queryClient: QueryClient,
  folderId: string,
  mediaId: string,
): MediaStatus | undefined {
  for (const [, data] of queryClient.getQueriesData<MediaPages>({
    queryKey: mediaKeys.folder(folderId),
  })) {
    for (const page of data?.pages ?? []) {
      const item = page.items.find((candidate) => candidate.id === mediaId);
      if (item) return item.status;
    }
  }
  return undefined;
}

/**
 * « Relancer » a failed media (POST /media/:id/retry): it shows `pending` at
 * once, in its grid and in the panel; on failure it goes back to `error` and
 * a toast says why.
 */
export function useRetryMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
    }: {
      id: string;
      folderId: string;
      error: string | null;
      filename: string;
    }) => apiFetch(mediaRetryPath(id), { method: "POST", schema: mediaSchema }),
    onMutate: ({ id, folderId }) => {
      progressStore.delete(id);
      setMediaStatus(queryClient, { mediaId: id, folderId, status: "pending", error: null });
      queryClient.setQueryData<ProcessingSummary>(processingKeys.summary, (summary) => {
        if (!summary) return summary;
        const item = summary.errors.find((candidate) => candidate.id === id);
        if (!item) return summary;
        return {
          ...summary,
          pendingCount: summary.pendingCount + 1,
          errorCount: Math.max(0, summary.errorCount - 1),
          errors: summary.errors.filter((candidate) => candidate.id !== id),
          active: [...summary.active, { ...item, status: "pending", error: null }],
        };
      });
    },
    onError: (error, { id, folderId, error: message, filename }) => {
      setMediaStatus(queryClient, { mediaId: id, folderId, status: "error", error: message });
      showToast("error", `${filename} n'a pas été relancé`, errorMessage(error));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: processingKeys.summary });
    },
  });
}
