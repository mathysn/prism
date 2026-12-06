import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStorage } from "../uploads/memory-storage.testing";
import { MEDIA_SORT_STORAGE_KEY, mediaSortOf, setMediaSort } from "./media-sort";

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("localStorage", storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("media sort per folder", () => {
  it("sorts by date until another order is chosen", () => {
    expect(mediaSortOf("japon")).toBe("date");
  });

  it("remembers the order of each folder, and stores only the non-default ones", () => {
    setMediaSort("japon", "name");
    setMediaSort("kyoto", "date");
    expect(mediaSortOf("japon")).toBe("name");
    expect(mediaSortOf("kyoto")).toBe("date");
    expect(JSON.parse(storage.getItem(MEDIA_SORT_STORAGE_KEY) ?? "")).toEqual({ japon: "name" });

    setMediaSort("japon", "date");
    expect(mediaSortOf("japon")).toBe("date");
    expect(storage.getItem(MEDIA_SORT_STORAGE_KEY)).toBeNull();
  });

  it("ignores a stored value it cannot read", () => {
    storage.setItem(MEDIA_SORT_STORAGE_KEY, "{oops");
    expect(mediaSortOf("japon")).toBe("date");
    storage.setItem(MEDIA_SORT_STORAGE_KEY, JSON.stringify({ japon: "size" }));
    expect(mediaSortOf("japon")).toBe("date");
    setMediaSort("kyoto", "name");
    expect(mediaSortOf("kyoto")).toBe("name");
  });
});
