import { describe, expect, it } from "vitest";
import {
  isPendingFolderId,
  pendingFolder,
  pendingFolderId,
  withChild,
  withConfirmedChild,
  withRenamedFolder,
  withoutChild,
} from "./folder-cache";
import { JAPON_ID, japonDetail, summary } from "./folder-test-data";

const names = (detail: typeof japonDetail) => detail.children.map((child) => child.name);

describe("optimistic folder cache", () => {
  it("marks pending ids, never real ones", () => {
    const id = pendingFolderId();
    expect(isPendingFolderId(id)).toBe(true);
    expect(isPendingFolderId(JAPON_ID)).toBe(false);
    expect(pendingFolderId()).not.toBe(id);
  });

  it("builds an empty pending folder in the parent", () => {
    const now = new Date("2026-12-02T12:00:00.000Z");
    expect(pendingFolder("pending-1", JAPON_ID, "Nara", now)).toEqual({
      id: "pending-1",
      parentId: JAPON_ID,
      name: "Nara",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      childCount: 0,
      mediaCount: 0,
    });
  });

  it("inserts at the natural-order place and counts it", () => {
    const next = withChild(japonDetail, pendingFolder("pending-1", JAPON_ID, "Nara"));
    expect(names(next)).toEqual(["Kyoto", "Nara", "Tokyo"]);
    expect(next.folder.childCount).toBe(3);
    // The cached detail is not mutated.
    expect(names(japonDetail)).toEqual(["Kyoto", "Tokyo"]);
  });

  it("removes a refused folder and its count", () => {
    const added = withChild(japonDetail, pendingFolder("pending-1", JAPON_ID, "Nara"));
    const back = withoutChild(added, "pending-1");
    expect(back).toEqual(japonDetail);
    expect(withoutChild(japonDetail, "pending-unknown")).toBe(japonDetail);
  });

  it("swaps the pending folder for the created one", () => {
    const added = withChild(japonDetail, pendingFolder("pending-1", JAPON_ID, "Nara"));
    const created = summary("d0000000-0000-4000-8000-00000000000c", "Nara");
    const confirmed = withConfirmedChild(added, "pending-1", created);
    expect(confirmed.children[1]).toEqual(created);
    expect(confirmed.folder.childCount).toBe(3);
    // Already replaced by a refetch: nothing to do.
    expect(withConfirmedChild(japonDetail, "pending-1", created)).toBe(japonDetail);
  });
});

describe("withRenamedFolder", () => {
  const kyotoId = "c0000000-0000-4000-8000-00000000000a";

  it("renames a sub-folder card and moves it to its new place", () => {
    const next = withRenamedFolder(japonDetail, kyotoId, "Uji");
    expect(names(next)).toEqual(["Tokyo", "Uji"]);
    expect(next.folder).toBe(japonDetail.folder);
    expect(names(japonDetail)).toEqual(["Kyoto", "Tokyo"]);
  });

  it("renames the folder itself and its breadcrumb link", () => {
    const next = withRenamedFolder(japonDetail, JAPON_ID, "Nippon");
    expect(next.folder.name).toBe("Nippon");
    expect(next.breadcrumb.at(-1)).toEqual({ id: JAPON_ID, name: "Nippon" });
  });

  it("renames an ancestor in the breadcrumb", () => {
    const vacancesId = japonDetail.breadcrumb[1]?.id ?? "";
    const next = withRenamedFolder(japonDetail, vacancesId, "Voyages");
    expect(next.breadcrumb.map((item) => item.name)).toEqual([
      "Dossiers",
      "Voyages",
      "2025",
      "Japon",
    ]);
    expect(next.children).toBe(japonDetail.children);
  });

  it("returns the same detail when the folder is not in it or already has the name", () => {
    expect(withRenamedFolder(japonDetail, "elsewhere", "Uji")).toBe(japonDetail);
    expect(withRenamedFolder(japonDetail, kyotoId, "Kyoto")).toBe(japonDetail);
  });
});
