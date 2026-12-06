import { type MediaPage, folderMediaQuerySchema } from "@prism/shared";
import { Hono } from "hono";
import { decodeMediaCursor, encodeMediaCursor, listFolderMedia, toMediaDto } from "../db/media";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import { requireOwnedFolder } from "../http/owned";
import type { MediaUrlSigner } from "./media-urls";

/** Media routes of a folder, mounted on `/folders` behind the session middleware. */
export function mediaRoutes({ urls }: { urls: MediaUrlSigner }) {
  return (
    new Hono<AppEnv>()
      /**
       * A page of the folder's grid (`?sort=date|name&cursor=&limit=`): newest
       * first by default, else by name; each media with its status and the
       * signed URL of its thumbnail once made. 404 for a folder that is not
       * the user's, 400 for a sort, cursor or limit the API did not give.
       */
      .get("/:id/media", async (c) => {
        const { db, user } = c.var;
        const folder = await requireOwnedFolder(db, user.id, c.req.param("id"));
        const query = folderMediaQuerySchema.safeParse(c.req.query());
        if (!query.success) throw ApiError.badRequest("La requête est invalide.");
        const { sort, cursor, limit } = query.data;
        const after = cursor === undefined ? null : decodeMediaCursor(cursor, sort);
        if (cursor !== undefined && after === null) {
          throw ApiError.badRequest("La requête est invalide.");
        }
        const page = await listFolderMedia(db, {
          ownerId: user.id,
          folderId: folder.id,
          sort,
          after,
          limit,
        });
        const items = await Promise.all(
          page.items.map(async ({ media, thumbKey }) =>
            toMediaDto(media, thumbKey === null ? null : await urls.derived(thumbKey)),
          ),
        );
        return c.json({
          items,
          nextCursor: page.next ? encodeMediaCursor(page.next) : null,
        } satisfies MediaPage);
      })
  );
}
