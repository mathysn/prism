import type { ServerEvent } from "@prism/shared";
import type { QueryClient } from "@tanstack/react-query";
import { mediaDetailKeys, mediaKeys } from "../media/media-api";
import { mediaStatusOf, processingKeys, setMediaStatus } from "./processing-api";
import { progressStore } from "./progress-store";

/** Views reloaded after events, gathered so a burst of events reloads each once. */
export interface RefreshScheduler {
  folder: (folderId: string) => void;
  summary: () => void;
  /** Everything: after a reconnection, when events may have been missed. */
  all: () => void;
  cancel: () => void;
}

/** Events arriving close together (a folder of photos finishing) reload the views once. */
export const REFRESH_DELAY_MS = 500;

export function createRefreshScheduler(
  queryClient: QueryClient,
  delayMs = REFRESH_DELAY_MS,
): RefreshScheduler {
  const folders = new Set<string>();
  let summary = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    for (const folderId of folders) {
      void queryClient.invalidateQueries({ queryKey: mediaKeys.folder(folderId) });
    }
    folders.clear();
    if (summary) void queryClient.invalidateQueries({ queryKey: processingKeys.summary });
    summary = false;
  };
  const schedule = () => {
    timer ??= setTimeout(flush, delayMs);
  };
  return {
    folder: (folderId) => {
      folders.add(folderId);
      schedule();
    },
    summary: () => {
      summary = true;
      schedule();
    },
    all: () => {
      progressStore.clear();
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all });
      void queryClient.invalidateQueries({ queryKey: mediaDetailKeys.all });
      void queryClient.invalidateQueries({ queryKey: processingKeys.summary });
    },
    cancel: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * Applies a server event to what the app shows. A status is set at once in
 * the media's grid; a media that became ready is reloaded (blurhash, size,
 * date read by the worker), as is a grid that does not know the media yet.
 * The panel reloads after every status change. A progress only goes to the
 * progress store, and marks a waiting media as running if its start was
 * missed.
 */
export function applyServerEvent(
  queryClient: QueryClient,
  refresh: RefreshScheduler,
  event: ServerEvent,
): void {
  const { mediaId, folderId } = event;
  if (event.type === "media.progress") {
    const { percent, current, playable } = event;
    progressStore.set(mediaId, { percent, current, playable });
    if (mediaStatusOf(queryClient, folderId, mediaId) === "pending") {
      setMediaStatus(queryClient, { mediaId, folderId, status: "processing", error: null });
    }
    return;
  }
  if (event.status !== "processing") progressStore.delete(mediaId);
  const found = setMediaStatus(queryClient, event);
  if (!found || event.status === "ready") refresh.folder(folderId);
  // Open in the viewer: its pictures may have just been made.
  const viewed = mediaDetailKeys.media(mediaId);
  if (queryClient.getQueriesData({ queryKey: viewed }).length > 0) {
    void queryClient.invalidateQueries({ queryKey: viewed });
  }
  refresh.summary();
}
