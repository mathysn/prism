import type { FolderDetail } from "@prism/shared";
import { describe, expect, it } from "vitest";
import {
  ROOT_LABEL,
  cardCountLabel,
  contentsLabel,
  folderCrumbs,
  folderPageMeta,
  folderUrl,
  provisionalPageMeta,
} from "./folder-format";

const at = "2026-12-02T10:00:00.000Z";
const ROOT = "0b6f9c1e-6a3e-4f3b-9a59-1d2f3c4b5a60";
const VACANCES = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const JAPON = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

function summary(
  id: string,
  parentId: string | null,
  name: string,
  counts: [number, number] = [0, 0],
) {
  return {
    id,
    parentId,
    name,
    createdAt: at,
    updatedAt: at,
    childCount: counts[0],
    mediaCount: counts[1],
  };
}

const vacances: FolderDetail = {
  folder: summary(VACANCES, ROOT, "Vacances", [1, 248]),
  breadcrumb: [
    { id: ROOT, name: "Dossiers" },
    { id: VACANCES, name: "Vacances" },
  ],
  children: [summary(JAPON, VACANCES, "Japon")],
};

describe("folder addresses", () => {
  it("gives the root / and the other folders /f/:id", () => {
    expect(folderUrl(ROOT, true)).toBe("/");
    expect(folderUrl(JAPON)).toBe(`/f/${JAPON}`);
  });

  it("names the root Mes photos in the breadcrumb, whatever its stored name", () => {
    expect(folderCrumbs(vacances.breadcrumb)).toEqual([
      { label: ROOT_LABEL, to: "/" },
      { label: "Vacances", to: `/f/${VACANCES}` },
    ]);
  });
});

describe("counts", () => {
  it.each([
    [0, 0, "Vide"],
    [1, 0, "1 dossier"],
    [3, 0, "3 dossiers"],
    [0, 1, "1 élément"],
    [4, 1204, "4 dossiers · 1 204 éléments"],
  ])("contents of %i folders and %i media: %s", (childCount, mediaCount, label) => {
    expect(contentsLabel({ childCount, mediaCount })).toBe(label);
  });

  it("keeps a folder card's count short", () => {
    expect(cardCountLabel({ childCount: 2, mediaCount: 86 })).toBe("86 éléments");
    expect(cardCountLabel({ childCount: 2, mediaCount: 0 })).toBe("2 dossiers");
    expect(cardCountLabel({ childCount: 0, mediaCount: 0 })).toBe("Vide");
  });
});

describe("page meta", () => {
  it("titles the page with the folder and its contents", () => {
    expect(folderPageMeta(vacances)).toEqual({
      title: "Vacances",
      crumbs: folderCrumbs(vacances.breadcrumb),
      subtitle: "1 dossier · 248 éléments",
    });
  });

  it("titles the root Mes photos", () => {
    const root: FolderDetail = {
      folder: summary(ROOT, null, "Dossiers"),
      breadcrumb: [{ id: ROOT, name: "Dossiers" }],
      children: [],
    };
    expect(folderPageMeta(root).title).toBe(ROOT_LABEL);
  });

  it("finds a loading child in its parent's cached detail", () => {
    expect(provisionalPageMeta(JAPON, [undefined, vacances])).toEqual({
      title: "Japon",
      crumbs: [
        { label: ROOT_LABEL, to: "/" },
        { label: "Vacances", to: `/f/${VACANCES}` },
        { label: "Japon", to: `/f/${JAPON}` },
      ],
    });
  });

  it("finds a loading ancestor in a cached breadcrumb", () => {
    expect(provisionalPageMeta(ROOT, [vacances]).title).toBe(ROOT_LABEL);
    expect(provisionalPageMeta(VACANCES, [vacances]).crumbs).toHaveLength(2);
  });

  it("falls back to a generic title for a direct link", () => {
    expect(provisionalPageMeta(JAPON, []).title).toBe("Dossier");
  });
});
