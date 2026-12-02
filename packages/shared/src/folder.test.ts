import { describe, expect, it } from "vitest";
import {
  FOLDER_NAME_MAX_LENGTH,
  compareFolderNames,
  createFolderInputSchema,
  folderDetailSchema,
  folderNameSchema,
  renameFolderInputSchema,
  validateFolderName,
} from "./folder";

const rootId = "0b6f9c1e-6a3e-4f3b-9a59-1d2f3c4b5a60";
const childId = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";

describe("folderNameSchema", () => {
  it("trims surrounding whitespace", () => {
    expect(folderNameSchema.parse("  Vacances 2026 \t")).toBe("Vacances 2026");
  });

  it("keeps inner spaces, accents and punctuation", () => {
    expect(folderNameSchema.parse("Été · Bretagne (2) & co.")).toBe("Été · Bretagne (2) & co.");
  });

  it("normalizes to NFC so macOS and Windows spellings match", () => {
    const decomposed = "Été";
    expect(folderNameSchema.parse(decomposed)).toBe("Été");
  });

  it.each(["", "   ", "\n\t"])("rejects a blank name %j", (name) => {
    expect(validateFolderName(name)).toEqual({
      ok: false,
      error: "Le nom ne peut pas être vide.",
    });
  });

  it("accepts exactly 255 characters", () => {
    expect(folderNameSchema.safeParse("a".repeat(FOLDER_NAME_MAX_LENGTH)).success).toBe(true);
  });

  it("rejects 256 characters", () => {
    expect(validateFolderName("a".repeat(FOLDER_NAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      error: "Le nom ne peut pas dépasser 255 caractères.",
    });
  });

  it("counts characters, not UTF-16 units", () => {
    // Each of these characters takes two UTF-16 units.
    expect(folderNameSchema.safeParse("𝄞".repeat(FOLDER_NAME_MAX_LENGTH)).success).toBe(true);
  });

  it("checks the length after trimming", () => {
    expect(folderNameSchema.safeParse(` ${"a".repeat(FOLDER_NAME_MAX_LENGTH)} `).success).toBe(
      true,
    );
  });

  it.each(["a/b", "/", "photos/"])("rejects a slash in %j", (name) => {
    expect(validateFolderName(name)).toEqual({
      ok: false,
      error: "Le nom ne peut pas contenir de « / ».",
    });
  });

  it.each(["a\u0000b", "a\nb", "a\u007fb"])("rejects control characters in %j", (name) => {
    expect(validateFolderName(name).ok).toBe(false);
  });

  it("allows a backslash, which is only a separator on Windows", () => {
    expect(validateFolderName("a\\b")).toEqual({ ok: true, name: "a\\b" });
  });

  it("rejects non-strings", () => {
    expect(folderNameSchema.safeParse(42).success).toBe(false);
  });
});

describe("folder payloads", () => {
  it("normalizes the name in a create payload", () => {
    expect(createFolderInputSchema.parse({ parentId: rootId, name: " Noël " })).toEqual({
      parentId: rootId,
      name: "Noël",
    });
  });

  it("requires a uuid parent", () => {
    expect(createFolderInputSchema.safeParse({ parentId: "root", name: "a" }).success).toBe(false);
  });

  it("validates the rename payload with the same rules", () => {
    expect(renameFolderInputSchema.safeParse({ name: "a/b" }).success).toBe(false);
    expect(renameFolderInputSchema.parse({ name: " b " })).toEqual({ name: "b" });
  });
});

describe("folderDetailSchema", () => {
  const now = new Date("2026-12-01T10:00:00.000Z").toISOString();
  const folder = {
    id: childId,
    parentId: rootId,
    name: "Été",
    createdAt: now,
    updatedAt: now,
    childCount: 0,
    mediaCount: 3,
  };

  it("accepts a folder with its breadcrumb and children", () => {
    const detail = {
      folder,
      breadcrumb: [
        { id: rootId, name: "Mes fichiers" },
        { id: childId, name: "Été" },
      ],
      children: [],
    };
    expect(folderDetailSchema.parse(detail)).toEqual(detail);
  });

  it("rejects an empty breadcrumb", () => {
    expect(folderDetailSchema.safeParse({ folder, breadcrumb: [], children: [] }).success).toBe(
      false,
    );
  });

  it("does not leak the materialized path", () => {
    const parsed = folderDetailSchema.parse({
      folder: { ...folder, path: `/${rootId}/${childId}/` },
      breadcrumb: [{ id: rootId, name: "Mes fichiers" }],
      children: [],
    });
    expect(parsed.folder).not.toHaveProperty("path");
  });

  it("requires the counts of the cards", () => {
    const withoutCount: Partial<typeof folder> = { ...folder };
    delete withoutCount.mediaCount;
    const detail = { folder, breadcrumb: [{ id: rootId, name: "Mes fichiers" }], children: [] };
    expect(folderDetailSchema.safeParse({ ...detail, children: [withoutCount] }).success).toBe(
      false,
    );
    expect(
      folderDetailSchema.safeParse({ ...detail, folder: { ...folder, childCount: -1 } }).success,
    ).toBe(false);
  });
});

describe("compareFolderNames", () => {
  const sorted = (names: string[]) => [...names].sort(compareFolderNames);

  it("puts 2 before 10", () => {
    expect(sorted(["10", "2", "1"])).toEqual(["1", "2", "10"]);
    expect(sorted(["Photo 10", "Photo 9", "Photo 100"])).toEqual([
      "Photo 9",
      "Photo 10",
      "Photo 100",
    ]);
  });

  it("ignores case and accents, as on a disk", () => {
    expect(sorted(["été", "Famille", "Eté 2", "archives"])).toEqual([
      "archives",
      "été",
      "Eté 2",
      "Famille",
    ]);
  });

  it("orders names equal but for case the same way every time", () => {
    expect(sorted(["Photos", "photos"])).toEqual(sorted(["photos", "Photos"]));
    expect(compareFolderNames("a", "a")).toBe(0);
  });
});
