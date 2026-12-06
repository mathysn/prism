import {
  MEDIA_SIBLINGS,
  type MediaDetail,
  type VariantKind,
  imageVariantKinds,
  mediaDetailQuerySchema,
} from "@prism/shared";
import { Hono } from "hono";
import { type GridMedia, listMediaVariants, mediaPlace, toMediaDto } from "../db/media";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import { requireOwnedMedia } from "../http/owned";
import type { MediaUrlSigner } from "./media-urls";

const signedKinds = new Set<VariantKind>(imageVariantKinds);

/** Media routes by id, mounted on `/media` behind the session middleware. */
export function mediaDetailRoutes({ urls }: { urls: MediaUrlSigner }) {
  const toDto = async ({ media, thumbKey }: GridMedia) =>
    toMediaDto(media, thumbKey === null ? null : await urls.derived(thumbKey));

  return (
    new Hono<AppEnv>()
      /**
       * A media for the viewer (`?sort=date|name`, the grid's order): its
       * details, EXIF and location, its pictures by signed URL (thumbnail,
       * previews, video poster), and its place in the folder's grid with its
       * neighbors. 404 for a media that is not the user's, 400 for an order
       * the API does not know.
       */
      .get("/:id", async (c) => {
        const { db, user } = c.var;
        const owned = await requireOwnedMedia(db, user.id, c.req.param("id"));
        const query = mediaDetailQuerySchema.safeParse(c.req.query());
        if (!query.success) throw ApiError.badRequest("La requête est invalide.");
        const { sort } = query.data;
        const [allVariants, place] = await Promise.all([
          listMediaVariants(db, owned.id),
          mediaPlace(db, { row: owned, sort, limit: MEDIA_SIBLINGS }),
        ]);
        const pictures = allVariants.filter((variant) => signedKinds.has(variant.kind));
        const [variants, previous, next] = await Promise.all([
          Promise.all(
            pictures.map(async (variant) => ({
              kind: variant.kind,
              url: await urls.derived(variant.s3Key),
              mime: variant.mime,
              width: variant.width,
              height: variant.height,
              sizeBytes: variant.sizeBytes,
            })),
          ),
          Promise.all(place.previous.map(toDto)),
          Promise.all(place.next.map(toDto)),
        ]);
        const thumbUrl = variants.find((variant) => variant.kind === "thumb")?.url ?? null;
        return c.json({
          ...toMediaDto(owned, thumbUrl),
          exif: owned.exif ?? null,
          lat: owned.lat,
          lng: owned.lng,
          variants,
          siblings: { sort, index: place.index, total: place.total, previous, next },
        } satisfies MediaDetail);
      })
  );
}
