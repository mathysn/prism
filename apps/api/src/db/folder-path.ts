/**
 * Materialized folder paths: `/{rootId}/{childId}/…/{id}/`.
 * Built from ids, not names, so renaming a folder never rewrites paths.
 */

export function folderPath(parentPath: string | null, id: string): string {
  return `${parentPath ?? "/"}${id}/`;
}

/** `LIKE` pattern matching every strict descendant of the folder at `path`. */
export function descendantsPattern(path: string): string {
  return `${path.replace(/[\\%_]/g, (c) => `\\${c}`)}_%`;
}

/** Ancestor ids from the root down to the parent (the folder itself excluded). */
export function ancestorIds(path: string): string[] {
  return path.split("/").filter(Boolean).slice(0, -1);
}
