import {
  type BreadcrumbItem,
  type FolderDetail,
  type FolderSummary,
  compareFolderNames,
} from "@prism/shared";
import { and, count, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { ancestorIds } from "../db/folder-path";
import { type Folder, folders, media } from "../db/schema";

/** Direct sub-folders and media of each folder, in two grouped queries. */
async function countContents(db: Db, ownerId: string, ids: string[]) {
  const [childRows, mediaRows] = await Promise.all([
    db
      .select({ id: folders.parentId, total: count() })
      .from(folders)
      .where(and(eq(folders.ownerId, ownerId), inArray(folders.parentId, ids)))
      .groupBy(folders.parentId),
    db
      .select({ id: media.folderId, total: count() })
      .from(media)
      .where(and(eq(media.ownerId, ownerId), inArray(media.folderId, ids)))
      .groupBy(media.folderId),
  ]);
  const children = new Map(childRows.map((row) => [row.id, row.total]));
  const items = new Map(mediaRows.map((row) => [row.id, row.total]));
  return (folder: Folder): FolderSummary =>
    toFolderSummary(folder, {
      childCount: children.get(folder.id) ?? 0,
      mediaCount: items.get(folder.id) ?? 0,
    });
}

/** A folder row as the API shows it, with its direct contents counted. */
export function toFolderSummary(
  folder: Folder,
  counts: Pick<FolderSummary, "childCount" | "mediaCount">,
): FolderSummary {
  return {
    id: folder.id,
    parentId: folder.parentId,
    name: folder.name,
    createdAt: folder.createdAt.toISOString(),
    updatedAt: folder.updatedAt.toISOString(),
    ...counts,
  };
}

/** One folder with its direct contents counted (answer of `PATCH /folders/:id`). */
export async function getFolderSummary(
  db: Db,
  ownerId: string,
  folder: Folder,
): Promise<FolderSummary> {
  const summarize = await countContents(db, ownerId, [folder.id]);
  return summarize(folder);
}

/** Ancestors of the folder, root first, then the folder itself. */
async function breadcrumbOf(db: Db, ownerId: string, folder: Folder): Promise<BreadcrumbItem[]> {
  const ids = ancestorIds(folder.path);
  const self = { id: folder.id, name: folder.name };
  if (ids.length === 0) return [self];
  const rows = await db
    .select({ id: folders.id, name: folders.name })
    .from(folders)
    .where(and(eq(folders.ownerId, ownerId), inArray(folders.id, ids)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ancestors = ids.map((id) => {
    const item = byId.get(id);
    if (!item) throw new Error(`Broken path for folder ${folder.id}: ${folder.path}`);
    return item;
  });
  return [...ancestors, self];
}

/**
 * What `GET /folders/:id` returns for a folder already checked to belong to
 * `ownerId`: the folder with its counts, its breadcrumb, and its sub-folders
 * in natural name order ("2" before "10").
 */
export async function getFolderDetail(
  db: Db,
  ownerId: string,
  folder: Folder,
): Promise<FolderDetail> {
  const [children, breadcrumb] = await Promise.all([
    db
      .select()
      .from(folders)
      .where(and(eq(folders.ownerId, ownerId), eq(folders.parentId, folder.id))),
    breadcrumbOf(db, ownerId, folder),
  ]);
  const summarize = await countContents(db, ownerId, [
    folder.id,
    ...children.map((child) => child.id),
  ]);
  return {
    folder: summarize(folder),
    breadcrumb,
    children: children.map(summarize).sort((a, b) => compareFolderNames(a.name, b.name)),
  };
}
