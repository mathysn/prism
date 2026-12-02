import { type FolderDetail, ROOT_FOLDER_ALIAS } from "@prism/shared";
import { Hono } from "hono";
import { ensureRootFolder } from "../db/folders";
import type { AppEnv } from "../http/app-env";
import { requireOwnedFolder } from "../http/owned";
import { getFolderDetail } from "./folder-detail";

/** Folder routes, mounted on `/folders` behind the session middleware. */
export const folderRoutes = new Hono<AppEnv>().get("/:id", async (c) => {
  const { db, user } = c.var;
  const id = c.req.param("id");
  // The root is created on first use: a new account lands on an empty root.
  const folder =
    id === ROOT_FOLDER_ALIAS
      ? await ensureRootFolder(db, user.id)
      : await requireOwnedFolder(db, user.id, id);
  return c.json((await getFolderDetail(db, user.id, folder)) satisfies FolderDetail);
});
