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

export class RootFolderRenameError extends Error {
  constructor() {
    super("The root folder cannot be renamed");
    this.name = "RootFolderRenameError";
  }
}

/**
 * Renames a folder of `ownerId` in one transaction (row locked, so two
 * renames of the same folder run one after the other). Paths are made of
 * ids (`folder-path.ts`), so neither this folder's path nor its descendants'
 * change, and S3 keys never depend on folders: only `name` and `updated_at`
 * are written. Same name: the row is returned unchanged.
 * Raises `FolderNotFoundError`, `RootFolderRenameError`, or the
 * `folders_parent_id_name_unique` violation (23505) when a sibling has the name.
 */
export async function renameFolder(
  db: Db,
  input: { ownerId: string; id: string; name: string },
): Promise<Folder> {
  return db.transaction(async (tx) => {
    const [folder] = await tx
      .select()
      .from(folders)
      .where(and(eq(folders.id, input.id), eq(folders.ownerId, input.ownerId)))
      .for("update");
    if (!folder) {
      throw new FolderNotFoundError(input.id);
    }
    if (folder.parentId === null) {
      throw new RootFolderRenameError();
    }
    if (folder.name === input.name) {
      return folder;
    }
    const [renamed] = await tx
      .update(folders)
      .set({ name: input.name })
      .where(eq(folders.id, folder.id))
      .returning();
    if (!renamed) {
      throw new Error("Folder update returned no row");
    }
    return renamed;
  });
}

/**
 * Finds or creates, below the owner's folder `parentId`, the chain of
 * sub-folders `names` (top down), and returns the last one (the parent
 * itself when `names` is empty). Idempotent and safe in parallel: each
 * level is an insert that does nothing when the name is taken
 * (`folders_parent_id_name_unique`), then a read of the row that holds it,
 * so two files of the same new sub-folder never create it twice. An
 * existing folder of the same name is reused (names are case-sensitive).
 * Raises `FolderNotFoundError` when `parentId` is not the owner's.
 */
export async function ensureFolderPath(
  db: Db,
  input: { ownerId: string; parentId: string; names: readonly string[] },
): Promise<Folder> {
  const [parent] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, input.parentId), eq(folders.ownerId, input.ownerId)));
  if (!parent) {
    throw new FolderNotFoundError(input.parentId);
  }
  let current = parent;
  for (const name of input.names) {
    const id = crypto.randomUUID();
    await db
      .insert(folders)
      .values({
        id,
        ownerId: input.ownerId,
        parentId: current.id,
        name,
        path: folderPath(current.path, id),
      })
      .onConflictDoNothing({ target: [folders.parentId, folders.name] });
    const [child] = await db
      .select()
      .from(folders)
      .where(
        and(
          eq(folders.parentId, current.id),
          eq(folders.name, name),
          eq(folders.ownerId, input.ownerId),
        ),
      );
    if (!child) {
      throw new Error(`Folder ${name} under ${current.id} neither created nor found`);
    }
    current = child;
  }
  return current;
}
