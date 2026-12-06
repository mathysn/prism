import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { serverEventSchema } from "./events";
import {
  folderMediaQuerySchema,
  mediaDetailQuerySchema,
  mediaDetailSchema,
  mediaSchema,
} from "./media";
import {
  cursorPageSchema,
  cursorQuerySchema,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from "./pagination";

const mediaId = "8c3b1d2e-4f5a-4b6c-9d7e-0f1a2b3c4d5e";
const folderId = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const at = "2026-07-14T18:32:05.000Z";

const media = {
  id: mediaId,
  folderId,
  type: "photo",
  filename: "IMG_0001.HEIC",
  sizeBytes: 2_481_204,
  mime: "image/heic",
  width: 4032,
  height: 3024,
  durationS: null,
  takenAt: at,
  blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  thumbUrl: "http://localhost:9000/derived/x/thumb?X-Amz-Signature=abc",
  status: "ready",
  error: null,
  createdAt: at,
} as const;

describe("mediaSchema", () => {
  it("accepts a media as the API serializes it", () => {
    expect(mediaSchema.parse(JSON.parse(JSON.stringify(media)))).toEqual(media);
  });

  it("rejects an unknown status", () => {
    expect(mediaSchema.safeParse({ ...media, status: "done" }).success).toBe(false);
  });

  it("rejects a date without timezone", () => {
    expect(mediaSchema.safeParse({ ...media, takenAt: "2026-07-14 18:32" }).success).toBe(false);
  });
});

describe("folderMediaQuerySchema", () => {
  it("sorts by date by default", () => {
    expect(folderMediaQuerySchema.parse({})).toEqual({ sort: "date", limit: PAGE_SIZE_DEFAULT });
  });

  it("accepts the name order and rejects any other", () => {
    expect(folderMediaQuerySchema.parse({ sort: "name", limit: "120" })).toMatchObject({
      sort: "name",
      limit: 120,
    });
    expect(folderMediaQuerySchema.safeParse({ sort: "size" }).success).toBe(false);
  });
});

describe("mediaDetailSchema", () => {
  it("adds EXIF, location and variants with signed URLs", () => {
    const detail = {
      ...media,
      exif: { Make: "Apple", FNumber: 1.8 },
      lat: 48.39,
      lng: -4.49,
      variants: [
        {
          kind: "thumb",
          url: "http://localhost:9000/derived/x/thumb.webp?X-Amz-Signature=abc",
          mime: "image/webp",
          width: 400,
          height: 300,
          sizeBytes: 18_200,
        },
      ],
      siblings: { sort: "date", index: 3, total: 12, previous: [], next: [media] },
    };
    expect(mediaDetailSchema.parse(detail)).toEqual(detail);
  });

  it("rejects an out of range latitude", () => {
    expect(
      mediaDetailSchema.safeParse({
        ...media,
        exif: null,
        lat: 91,
        lng: 0,
        variants: [],
        siblings: { sort: "date", index: 0, total: 1, previous: [], next: [] },
      }).success,
    ).toBe(false);
  });

  it("takes the order of the grid, by date unless told otherwise", () => {
    expect(mediaDetailQuerySchema.parse({})).toEqual({ sort: "date" });
    expect(mediaDetailQuerySchema.parse({ sort: "name" })).toEqual({ sort: "name" });
    expect(mediaDetailQuerySchema.safeParse({ sort: "size" }).success).toBe(false);
  });
});

describe("cursor pagination", () => {
  const page = cursorPageSchema(mediaSchema);

  it("parses a page and its next cursor", () => {
    expect(page.parse({ items: [media], nextCursor: "abc" }).items).toHaveLength(1);
    expect(page.parse({ items: [], nextCursor: null }).nextCursor).toBeNull();
  });

  it("validates each item", () => {
    expect(page.safeParse({ items: [{ id: mediaId }], nextCursor: null }).success).toBe(false);
  });

  it("reads the query string with a default page size", () => {
    expect(cursorQuerySchema.parse({})).toEqual({ limit: PAGE_SIZE_DEFAULT });
    expect(cursorQuerySchema.parse({ cursor: "abc", limit: "20" })).toEqual({
      cursor: "abc",
      limit: 20,
    });
  });

  it.each(["0", String(PAGE_SIZE_MAX + 1), "1.5", "x"])("rejects limit=%s", (limit) => {
    expect(cursorQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it("infers the item type", () => {
    type Page = z.infer<typeof page>;
    const first: Page["items"][number]["status"] = "pending";
    expect(first).toBe("pending");
  });
});

describe("serverEventSchema", () => {
  it("parses a status event", () => {
    const event = {
      type: "media.status",
      mediaId,
      folderId,
      status: "error",
      error: "HEIC illisible",
    };
    expect(serverEventSchema.parse(event)).toEqual(event);
  });

  it("parses a video progress event", () => {
    const event = {
      type: "media.progress",
      mediaId,
      folderId,
      percent: 42,
      current: "hls_1080p",
      playable: true,
    };
    expect(serverEventSchema.parse(event)).toEqual(event);
    expect(() => serverEventSchema.parse({ ...event, percent: 101 })).toThrow();
  });

  it("rejects an unknown event type", () => {
    expect(serverEventSchema.safeParse({ type: "media.deleted", mediaId, folderId }).success).toBe(
      false,
    );
  });
});
