import type { Media, MediaPage } from "@prism/shared";
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mediaDetailKeys, mediaKeys } from "../media/media-api";
import { REFRESH_DELAY_MS, applyServerEvent, createRefreshScheduler } from "./apply-server-event";
import { processingKeys } from "./processing-api";
import { progressStore } from "./progress-store";

const folderId = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const otherFolderId = "6e3b8f51-4d2c-4caf-9a8b-3f7e2d1c0b92";
const at = "2026-07-14T18:32:05.000Z";

function media(id: string, status: Media["status"]): Media {
  return {
    id,
    folderId,
    type: "video",
    filename: `${id.slice(0, 4)}.mov`,
    sizeBytes: 1024,
    mime: "video/quicktime",
    width: null,
    height: null,
    durationS: null,
    takenAt: at,
    blurhash: null,
    thumbUrl: null,
    status,
    error: null,
    createdAt: at,
  };
}

const a = "8c3b1d2e-4f5a-4b6c-9d7e-0f1a2b3c4d5e";
const b = "9d4c2e3f-5a6b-4c7d-8e8f-1a2b3c4d5e6f";

let queryClient: QueryClient;
let refresh: ReturnType<typeof createRefreshScheduler>;
let invalidate: MockInstance<QueryClient["invalidateQueries"]>;

function pages(sort: "date" | "name" = "date"): InfiniteData<MediaPage, string | null> | undefined {
  return queryClient.getQueryData(mediaKeys.grid(folderId, sort));
}

beforeEach(() => {
  vi.useFakeTimers();
  queryClient = new QueryClient();
  queryClient.setQueryData<InfiniteData<MediaPage, string | null>>(
    mediaKeys.grid(folderId, "date"),
    {
      pages: [
        { items: [media(a, "pending")], nextCursor: "next" },
        { items: [media(b, "processing")], nextCursor: null },
      ],
      pageParams: [null, "next"],
    },
  );
  refresh = createRefreshScheduler(queryClient);
  invalidate = vi.spyOn(queryClient, "invalidateQueries");
  progressStore.clear();
});

afterEach(() => {
  refresh.cancel();
  vi.useRealTimers();
});

function invalidated() {
  return invalidate.mock.calls.map(([filters]) => filters?.queryKey);
}

describe("applyServerEvent", () => {
  it("sets a status at once in the media's grid, then reloads the panel", () => {
    applyServerEvent(queryClient, refresh, {
      type: "media.status",
      mediaId: b,
      folderId,
      status: "error",
      error: "La conversion a échoué.",
    });
    expect(pages()?.pages[1]?.items[0]).toMatchObject({
      status: "error",
      error: "La conversion a échoué.",
    });
    expect(invalidated()).toEqual([]);
    vi.advanceTimersByTime(REFRESH_DELAY_MS);
    expect(invalidated()).toEqual([processingKeys.summary]);
  });

  it("sets the status in the grid of every order loaded", () => {
    queryClient.setQueryData<InfiniteData<MediaPage, string | null>>(
      mediaKeys.grid(folderId, "name"),
      {
        pages: [{ items: [media(b, "processing"), media(a, "pending")], nextCursor: null }],
        pageParams: [null],
      },
    );
    applyServerEvent(queryClient, refresh, {
      type: "media.status",
      mediaId: a,
      folderId,
      status: "processing",
      error: null,
    });
    expect(pages()?.pages[0]?.items[0]?.status).toBe("processing");
    expect(pages("name")?.pages[0]?.items[1]?.status).toBe("processing");
  });

  it("reloads the grid of a media that became ready, once for a burst", () => {
    for (const mediaId of [a, b]) {
      applyServerEvent(queryClient, refresh, {
        type: "media.status",
        mediaId,
        folderId,
        status: "ready",
        error: null,
      });
    }
    expect(pages()?.pages.flatMap((page) => page.items.map((item) => item.status))).toEqual([
      "ready",
      "ready",
    ]);
    vi.advanceTimersByTime(REFRESH_DELAY_MS);
    expect(invalidated()).toEqual([mediaKeys.folder(folderId), processingKeys.summary]);
  });

  it("reloads a grid that does not know the media yet", () => {
    applyServerEvent(queryClient, refresh, {
      type: "media.status",
      mediaId: crypto.randomUUID(),
      folderId: otherFolderId,
      status: "pending",
      error: null,
    });
    vi.advanceTimersByTime(REFRESH_DELAY_MS);
    expect(invalidated()).toEqual([mediaKeys.folder(otherFolderId), processingKeys.summary]);
  });

  it("keeps the progress apart, marks a waiting media as running, forgets it when done", () => {
    applyServerEvent(queryClient, refresh, {
      type: "media.progress",
      mediaId: a,
      folderId,
      percent: 40,
      current: "hls_720p",
      playable: false,
    });
    expect(progressStore.get(a)).toEqual({ percent: 40, current: "hls_720p", playable: false });
    expect(pages()?.pages[0]?.items[0]?.status).toBe("processing");
    vi.advanceTimersByTime(REFRESH_DELAY_MS);
    expect(invalidated()).toEqual([]);

    applyServerEvent(queryClient, refresh, {
      type: "media.status",
      mediaId: a,
      folderId,
      status: "ready",
      error: null,
    });
    expect(progressStore.get(a)).toBeUndefined();
  });

  it("reloads everything after a reconnection", () => {
    progressStore.set(a, { percent: 10, current: null, playable: false });
    refresh.all();
    expect(progressStore.get(a)).toBeUndefined();
    expect(invalidated()).toEqual([mediaKeys.all, mediaDetailKeys.all, processingKeys.summary]);
  });

  it("reloads the media open in the viewer when its status changes", () => {
    queryClient.setQueryData(mediaDetailKeys.detail(b, "date"), { ...media(b, "processing") });
    applyServerEvent(queryClient, refresh, {
      type: "media.status",
      mediaId: b,
      folderId,
      status: "ready",
      error: null,
    });
    expect(invalidated()).toEqual([mediaDetailKeys.media(b)]);
  });
});
