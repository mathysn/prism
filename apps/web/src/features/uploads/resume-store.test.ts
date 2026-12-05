import { ABANDONED_UPLOAD_AFTER_MS } from "@prism/shared";
import { describe, expect, it } from "vitest";
import { MemoryStorage } from "./memory-storage.testing";
import {
  ResumeStore,
  UNFINISHED_UPLOADS_KEY,
  type UnfinishedUpload,
  uploadKey,
} from "./resume-store";

const ENDPOINT = "http://localhost/api/uploads";
const NOW = 10 * ABANDONED_UPLOAD_AFTER_MS;

function entry(name: string, patch: Partial<UnfinishedUpload> = {}): UnfinishedUpload {
  const identity = { folderId: "f1", name, relativePath: null, size: 10, lastModified: 5 };
  return {
    ...identity,
    key: uploadKey(identity),
    folderName: "Japon",
    startedAt: NOW,
    seenAt: NOW,
    ...patch,
  };
}

function setup() {
  const storage = new MemoryStorage();
  return {
    storage,
    store: new ResumeStore(
      storage,
      () => ENDPOINT,
      () => NOW,
    ),
  };
}

describe("uploadKey", () => {
  it("is the same for the same file into the same folder, and differs otherwise", () => {
    const file = { folderId: "f1", name: "a.jpg", relativePath: null, size: 10, lastModified: 5 };
    expect(uploadKey(file)).toBe(uploadKey({ ...file }));
    expect(uploadKey(file)).not.toBe(uploadKey({ ...file, folderId: "f2" }));
    expect(uploadKey(file)).not.toBe(uploadKey({ ...file, lastModified: 6 }));
    expect(uploadKey(file)).not.toBe(uploadKey({ ...file, relativePath: "Voyage/a.jpg" }));
  });
});

describe("ResumeStore", () => {
  it("keeps one entry per upload, updated when it starts again", () => {
    const { store } = setup();
    store.save(entry("a.jpg"));
    store.save(entry("b.jpg"));
    store.save(entry("a.jpg", { folderName: "Kyoto" }));
    expect(store.list().map((upload) => [upload.name, upload.folderName])).toEqual([
      ["b.jpg", "Japon"],
      ["a.jpg", "Kyoto"],
    ]);
  });

  it("marks uploads alive or left behind", () => {
    const { store } = setup();
    store.save(entry("a.jpg"));
    store.save(entry("b.jpg"));
    store.mark(new Set([entry("a.jpg").key]), 0);
    expect(store.list().map((upload) => upload.seenAt)).toEqual([0, NOW]);
  });

  it("drops uploads without news for 7 days: the server has dropped them too", () => {
    const { store } = setup();
    const old = NOW - ABANDONED_UPLOAD_AFTER_MS - 1;
    store.save(entry("old.jpg", { startedAt: old, seenAt: old }));
    store.save(entry("recent.jpg", { startedAt: old, seenAt: NOW - 1000 }));
    expect(store.list().map((upload) => upload.name)).toEqual(["recent.jpg"]);
  });

  it("forgets an upload with its tus fingerprints, and returns their URLs", () => {
    const { storage, store } = setup();
    const a = entry("a.jpg");
    const longer = entry("a.jpg", { key: `${a.key}x` });
    store.save(a);
    storage.setItem(`tus::tus-${a.key}-${ENDPOINT}::1`, JSON.stringify({ uploadUrl: "u/1" }));
    storage.setItem(`tus::tus-${longer.key}-${ENDPOINT}::2`, JSON.stringify({ uploadUrl: "u/2" }));
    storage.setItem("prism.theme", "dark");

    expect(store.remove(a.key)).toEqual(["u/1"]);
    expect(store.list()).toEqual([]);
    expect(storage.getItem(UNFINISHED_UPLOADS_KEY)).toBeNull();
    expect(storage.getItem(`tus::tus-${longer.key}-${ENDPOINT}::2`)).not.toBeNull();
    expect(storage.getItem("prism.theme")).toBe("dark");
  });

  it("ignores what it cannot read, and works without storage", () => {
    const { storage, store } = setup();
    storage.setItem(UNFINISHED_UPLOADS_KEY, "{oops");
    expect(store.list()).toEqual([]);
    storage.setItem(UNFINISHED_UPLOADS_KEY, JSON.stringify([{ name: "a.jpg" }, entry("b.jpg")]));
    expect(store.list().map((upload) => upload.name)).toEqual(["b.jpg"]);

    const none = new ResumeStore(null, () => ENDPOINT);
    none.save(entry("a.jpg"));
    expect(none.list()).toEqual([]);
    expect(none.remove("x")).toEqual([]);
  });
});
