import { type MediaPage, cursorQuerySchema } from "@prism/shared";
import { Hono } from "hono";
import { decodeMediaCursor, encodeMediaCursor, listFolderMedia, toMediaDto } from "../db/media";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import { requireOwnedFolder } from "../http/owned";

/** Media routes of a folder, mounted on `/folders` behind the session middleware. */
export const mediaRoutes = new Hono<AppEnv>()
  /**
   * A page of the folder's media, newest first (`?cursor=&limit=`), with
   * their processing status. 404 for a folder that is not the user's, 400
   * for a cursor or limit the API did not give. Sorting by name and signed
   * thumbnail URLs come with the grid (US-16).
   */
  .get("/:id/media", async (c) => {
    const { db, user } = c.var;
    const folder = await requireOwnedFolder(db, user.id, c.req.param("id"));
    const query = cursorQuerySchema.safeParse(c.req.query());
    if (!query.success) throw ApiError.badRequest("La requête est invalide.");
    const after = query.data.cursor === undefined ? null : decodeMediaCursor(query.data.cursor);
    if (query.data.cursor !== undefined && after === null) {
      throw ApiError.badRequest("La requête est invalide.");
    }
    const page = await listFolderMedia(db, {
      ownerId: user.id,
      folderId: folder.id,
      after,
      limit: query.data.limit,
    });
    return c.json({
      items: page.items.map(toMediaDto),
      nextCursor: page.next ? encodeMediaCursor(page.next) : null,
    } satisfies MediaPage);
  });
