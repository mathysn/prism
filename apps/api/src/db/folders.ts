import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { folderPath } from "./folder-path";
import { type Folder, folders } from "./schema";

export const ROOT_FOLDER_NAME = "Dossiers";

/** Returns the owner's implicit root folder, creating it on first use. */
export async function ensureRootFolder(db: Db, ownerId: string): Promise<Folder> {
  const id = crypto.randomUUID();
  await db
    .insert(folders)
    .values({ id, ownerId, parentId: null, name: ROOT_FOLDER_NAME, path: folderPath(null, id) })
    .onConflictDoNothing();
  const [root] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.ownerId, ownerId), isNull(folders.parentId)));
  if (!root) {
    throw new Error(`Root folder missing for owner ${ownerId}`);
  }
  return root;
}

export class FolderNotFoundError extends Error {
  constructor(id: string) {
    super(`Folder ${id} not found`);
    this.name = "FolderNotFoundError";
  }
}

/**
 * Creates a sub-folder. Parent lookup (scoped to the owner) and insert run in
 * one transaction so the materialized path always matches the parent's.
 * A duplicate name under the same parent raises the
 * `folders_parent_id_name_unique` violation (23505).
 */
export async function createFolder(
  db: Db,
  input: { ownerId: string; parentId: string; name: string },
): Promise<Folder> {
  return db.transaction(async (tx) => {
    const [parent] = await tx
      .select({ path: folders.path })
      .from(folders)
      .where(and(eq(folders.id, input.parentId), eq(folders.ownerId, input.ownerId)))
      .for("share");
    if (!parent) {
      throw new FolderNotFoundError(input.parentId);
    }
    const id = crypto.randomUUID();
    const [folder] = await tx
      .insert(folders)
      .values({
        id,
        ownerId: input.ownerId,
        parentId: input.parentId,
        name: input.name,
        path: folderPath(parent.path, id),
      })
      .returning();
    if (!folder) {
      throw new Error("Folder insert returned no row");
    }
    return folder;
  });
}
