import type { Media, MediaDetail } from "@prism/shared";
import { describe, expect, it } from "vitest";
import { placeOf } from "./viewer-place";

function media(name: string): Media {
  return {
    id: `00000000-0000-4000-8000-${name.padStart(12, "0")}`,
    folderId: "00000000-0000-4000-8000-000000000000",
    type: "photo",
    filename: `${name}.jpg`,
    sizeBytes: 1,
    mime: "image/jpeg",
    width: 4,
    height: 3,
    durationS: null,
    takenAt: "2025-03-14T10:00:00.000Z",
    blurhash: null,
    thumbUrl: null,
    status: "ready",
    error: null,
    createdAt: "2025-03-14T10:00:00.000Z",
  };
}

/** Media 10 of 40, between 6..9 and 11..14. */
const anchor: MediaDetail = {
  ...media("10"),
  exif: null,
  lat: null,
  lng: null,
  variants: [],
  siblings: {
    sort: "date",
    index: 10,
    total: 40,
    previous: ["9", "8", "7", "6"].map(media),
    next: ["11", "12", "13", "14"].map(media),
  },
};
const names = (items: Media[]) => items.map((item) => item.filename.replace(".jpg", ""));

describe("placeOf", () => {
  it("places the anchor itself", () => {
    const place = placeOf(anchor, media("10").id);
    expect(place).toMatchObject({ index: 10, total: 40 });
    expect(names(place?.previous ?? [])).toEqual(["9", "8", "7", "6"]);
    expect(names(place?.next ?? [])).toEqual(["11", "12", "13", "14"]);
  });

  it("places a neighbor before its own details load, nearest first", () => {
    const next = placeOf(anchor, media("12").id);
    expect(next?.current.filename).toBe("12.jpg");
    expect(next?.index).toBe(12);
    expect(names(next?.previous ?? [])).toEqual(["11", "10", "9", "8", "7", "6"]);
    expect(names(next?.next ?? [])).toEqual(["13", "14"]);

    const first = placeOf(anchor, media("6").id);
    expect(first?.index).toBe(6);
    expect(first?.previous).toEqual([]);
  });

  it("knows nothing of a media away from the anchor", () => {
    expect(placeOf(anchor, media("20").id)).toBeNull();
  });
});
