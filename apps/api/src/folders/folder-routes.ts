import {
  type FolderDetail,
  type FolderSummary,
  ROOT_FOLDER_ALIAS,
  createFolderInputSchema,
  renameFolderInputSchema,
} from "@prism/shared";
import { Hono } from "hono";
import {
  FolderNotFoundError,
  RootFolderRenameError,
  createFolder,
  ensureRootFolder,
  renameFolder,
} from "../db/folders";
import { isUniqueViolation } from "../db/pg-errors";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import { requireOwnedFolder } from "../http/owned";
import { parseJsonBody } from "../http/validate";
import { getFolderDetail, getFolderSummary, toFolderSummary } from "./folder-detail";

/** Same words as the 404 of `requireOwnedFolder`, for a parent deleted meanwhile. */
const PARENT_NOT_FOUND = "Ce dossier est introuvable.";
const FOLDER_NOT_FOUND = PARENT_NOT_FOUND;
const ROOT_NOT_RENAMABLE = "« Mes photos » ne peut pas être renommé.";

function nameTaken(name: string): ApiError {
  return ApiError.conflict(`Un dossier « ${name} » existe déjà ici.`);
}

/** Folder routes, mounted on `/folders` behind the session middleware. */
export const folderRoutes = new Hono<AppEnv>()
  .get("/:id", async (c) => {
    const { db, user } = c.var;
    const id = c.req.param("id");
    // The root is created on first use: a new account lands on an empty root.
    const folder =
      id === ROOT_FOLDER_ALIAS
        ? await ensureRootFolder(db, user.id)
        : await requireOwnedFolder(db, user.id, id);
    return c.json((await getFolderDetail(db, user.id, folder)) satisfies FolderDetail);
  })
  /**
   * Creates a sub-folder: 201 with the new folder, 400 for a name the shared
   * rules refuse, 404 for a parent that is not the user's, 409 when the parent
   * already holds a folder of that name (after trimming and NFC).
   */
  .post("/", async (c) => {
    const { db, user } = c.var;
    const input = await parseJsonBody(c, createFolderInputSchema);
    await requireOwnedFolder(db, user.id, input.parentId);
    try {
      const folder = await createFolder(db, { ownerId: user.id, ...input });
      return c.json(
        toFolderSummary(folder, { childCount: 0, mediaCount: 0 }) satisfies FolderSummary,
        201,
      );
    } catch (error) {
      if (error instanceof FolderNotFoundError) throw ApiError.notFound(PARENT_NOT_FOUND);
      if (isUniqueViolation(error)) {
        throw nameTaken(input.name);
      }
      throw error;
    }
  })
  /**
   * Renames a folder: 200 with the folder and its counts, 400 for a name the
   * shared rules refuse or for the root (by alias or id), 404 for a folder
   * that is not the user's, 409 when a sibling already has the name. The
   * path (ids) and the S3 keys stay as they are.
   */
  .patch("/:id", async (c) => {
    const { db, user } = c.var;
    const id = c.req.param("id");
    if (id === ROOT_FOLDER_ALIAS) throw ApiError.badRequest(ROOT_NOT_RENAMABLE);
    const folder = await requireOwnedFolder(db, user.id, id);
    if (folder.parentId === null) throw ApiError.badRequest(ROOT_NOT_RENAMABLE);
    const input = await parseJsonBody(c, renameFolderInputSchema);
    try {
      const renamed = await renameFolder(db, { ownerId: user.id, id: folder.id, ...input });
      return c.json((await getFolderSummary(db, user.id, renamed)) satisfies FolderSummary);
    } catch (error) {
      if (error instanceof FolderNotFoundError) throw ApiError.notFound(FOLDER_NOT_FOUND);
      if (error instanceof RootFolderRenameError) throw ApiError.badRequest(ROOT_NOT_RENAMABLE);
      if (isUniqueViolation(error)) throw nameTaken(input.name);
      throw error;
    }
  });
