import { isIgnoredEntryName } from "@prism/shared";
import type { ImportFile } from "./upload-manager";

/**
 * Reads what was dropped from the computer: lone files, and whole folders
 * walked down to their last file, each with its path from the dropped folder
 * (`Japon/Kyoto/IMG_0001.jpg`). Built on the entries API
 * (`webkitGetAsEntry`), which every current browser has. The types below are
 * the part of it used here, so tests can fake it.
 */

export interface DropDirectoryReader {
  readEntries(success: (entries: DropEntry[]) => void, error?: (error: DOMException) => void): void;
}

export interface DropEntry {
  readonly name: string;
  readonly isDirectory: boolean;
  /** Files only. */
  file?(success: (file: File) => void, error?: (error: DOMException) => void): void;
  /** Folders only. */
  createReader?(): DropDirectoryReader;
}

export interface DropItem {
  readonly kind: string;
  webkitGetAsEntry(): DropEntry | null;
  getAsFile(): File | null;
}

export interface DropData {
  readonly items: ArrayLike<DropItem>;
  readonly files: ArrayLike<File>;
}

export interface DroppedFiles {
  files: ImportFile[];
  /** Files or folders the browser could not read (a broken link, a denied folder). */
  unreadable: number;
}

function readFile(entry: DropEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    if (!entry.file) {
      reject(new Error(`${entry.name} is not a file`));
      return;
    }
    entry.file(resolve, reject);
  });
}

/** All entries of a folder: the reader gives them in batches (100 in Chrome) until an empty one. */
async function readEntries(entry: DropEntry): Promise<DropEntry[]> {
  if (!entry.createReader) throw new Error(`${entry.name} is not a folder`);
  const reader = entry.createReader();
  const all: DropEntry[] = [];
  for (;;) {
    const batch = await new Promise<DropEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) return all;
    all.push(...batch);
  }
}

/** Adds the files below `folder` (at `path`); hidden and system folders are not walked. */
async function walk(folder: DropEntry, path: string, into: DroppedFiles): Promise<void> {
  let entries: DropEntry[];
  try {
    entries = await readEntries(folder);
  } catch {
    into.unreadable += 1;
    return;
  }
  const folders = entries.filter((entry) => entry.isDirectory && !isIgnoredEntryName(entry.name));
  // Read side by side, listed in the folder's order.
  const files = await Promise.all(
    entries
      .filter((entry) => !entry.isDirectory)
      .map((entry) =>
        readFile(entry).then(
          (file): ImportFile => ({ file, relativePath: `${path}/${entry.name}` }),
          () => null,
        ),
      ),
  );
  for (const file of files) {
    if (file) into.files.push(file);
    else into.unreadable += 1;
  }
  for (const sub of folders) await walk(sub, `${path}/${sub.name}`, into);
}

/**
 * The dropped files, those of dropped folders included. Call it in the drop
 * event: the items are taken before its first `await`, after which the
 * browser empties the data transfer.
 */
export async function readDroppedFiles(data: DropData): Promise<DroppedFiles> {
  const items = Array.from(data.items);
  if (items.length === 0) {
    return {
      files: Array.from(data.files, (file) => ({ file, relativePath: null })),
      unreadable: 0,
    };
  }
  const dropped = items
    .filter((item) => item.kind === "file")
    .map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }));

  const result: DroppedFiles = { files: [], unreadable: 0 };
  for (const { entry, file } of dropped) {
    if (entry?.isDirectory) {
      if (!isIgnoredEntryName(entry.name)) await walk(entry, entry.name, result);
    } else if (file) {
      result.files.push({ file, relativePath: null });
    } else {
      result.unreadable += 1;
    }
  }
  return result;
}
