import { describe, expect, it } from "vitest";
import { type DropEntry, type DropItem, readDroppedFiles } from "./dropped-files";

/** A fake entry tree, like `webkitGetAsEntry` gives for a dropped folder. */
interface Tree {
  [name: string]: Tree | string;
}

function fileEntry(name: string, content: string, broken = false): DropEntry {
  return {
    name,
    isDirectory: false,
    file(success, error) {
      if (broken) error?.(new DOMException("gone", "NotFoundError"));
      else success(new File([content], name));
    },
  };
}

/** A folder whose reader gives its entries in batches of 2, like Chrome by 100. */
function folderEntry(name: string, tree: Tree): DropEntry {
  return {
    name,
    isDirectory: true,
    createReader() {
      const entries = Object.entries(tree).map(([child, value]) =>
        typeof value === "string"
          ? fileEntry(child, value, value === "broken")
          : folderEntry(child, value),
      );
      return {
        readEntries(success) {
          success(entries.splice(0, 2));
        },
      };
    },
  };
}

function item(entry: DropEntry): DropItem {
  return {
    kind: "file",
    webkitGetAsEntry: () => entry,
    getAsFile: () => (entry.isDirectory ? null : new File(["x"], entry.name)),
  };
}

const paths = (files: { relativePath: string | null; file: File }[]) =>
  files.map((entry) => entry.relativePath ?? `(seul) ${entry.file.name}`);

describe("readDroppedFiles", () => {
  it("walks dropped folders to their last file, in batches, with their path", async () => {
    const voyage = folderEntry("Voyage", {
      "a.jpg": "a",
      "b.jpg": "b",
      "c.jpg": "c",
      Japon: { "d.jpg": "d", Kyoto: { "e.mov": "e", "f.jpg": "f" } },
    });
    const { files, unreadable } = await readDroppedFiles({
      items: [item(voyage), item(fileEntry("seul.jpg", "s"))],
      files: [],
    });
    expect(paths(files)).toEqual([
      "Voyage/a.jpg",
      "Voyage/b.jpg",
      "Voyage/c.jpg",
      "Voyage/Japon/d.jpg",
      "Voyage/Japon/Kyoto/e.mov",
      "Voyage/Japon/Kyoto/f.jpg",
      "(seul) seul.jpg",
    ]);
    expect(unreadable).toBe(0);
  });

  it("does not walk hidden or system folders, and counts what it cannot read", async () => {
    const voyage = folderEntry("Voyage", {
      ".git": { "x.jpg": "x" },
      __MACOSX: { "y.jpg": "y" },
      "lien.jpg": "broken",
      "a.jpg": "a",
    });
    const { files, unreadable } = await readDroppedFiles({ items: [item(voyage)], files: [] });
    expect(paths(files)).toEqual(["Voyage/a.jpg"]);
    expect(unreadable).toBe(1);
  });

  it("falls back on the file list without items", async () => {
    const file = new File(["x"], "a.jpg");
    const { files } = await readDroppedFiles({ items: [], files: [file] });
    expect(files).toEqual([{ file, relativePath: null }]);
  });
});
