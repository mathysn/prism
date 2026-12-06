import { z } from "zod";
import { cursorPageSchema, cursorQuerySchema } from "./pagination";
import { idSchema, timestampSchema } from "./primitives";

/**
 * Value sets shared by the database enums (apps/api) and the API contracts.
 * Adding a value here requires a new Drizzle migration.
 */

export const mediaTypes = ["photo", "video"] as const;
export const mediaTypeSchema = z.enum(mediaTypes);
export type MediaType = z.infer<typeof mediaTypeSchema>;

/** pending: uploaded, waiting for the worker; ready: derivatives available. */
export const mediaStatuses = ["pending", "processing", "ready", "error"] as const;
export const mediaStatusSchema = z.enum(mediaStatuses);
export type MediaStatus = z.infer<typeof mediaStatusSchema>;

/**
 * Derivatives of a media, one row each in `media_variants`. Photos: `thumb`
 * (WebP, 400 px on the short side), `preview_avif` and `preview_webp` (2048 px
 * on the long side, AVIF first for the browsers that read it). Videos: `thumb`,
 * `poster` (WebP, 2048 px on the long side), one HLS rendition per quality
 * (`hls_360p` to `hls_1080p`, never above the source, and `hls_original` at the
 * source's size), each a media playlist with its fMP4 segments, and
 * `hls_master`, the playlist that lists the renditions ready so far.
 */
export const variantKinds = [
  "thumb",
  "preview_avif",
  "preview_webp",
  "poster",
  "hls_360p",
  "hls_720p",
  "hls_1080p",
  "hls_original",
  "hls_master",
] as const;
export const variantKindSchema = z.enum(variantKinds);
export type VariantKind = z.infer<typeof variantKindSchema>;

export const uploadStatuses = ["uploading", "completed", "failed"] as const;
export const uploadStatusSchema = z.enum(uploadStatuses);
export type UploadStatus = z.infer<typeof uploadStatusSchema>;

/**
 * A media as the API returns it in a folder's grid.
 * Dates are ISO strings; `takenAt` is the EXIF date, else the file's
 * modification date, else the upload date, so it is never null.
 */
export const mediaSchema = z.object({
  id: idSchema,
  folderId: idSchema,
  type: mediaTypeSchema,
  filename: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  mime: z.string().min(1),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  /** Seconds, videos only. */
  durationS: z.number().nonnegative().nullable(),
  takenAt: timestampSchema,
  blurhash: z.string().nullable(),
  /**
   * Signed URL of the thumbnail (WebP, 400 px on the short side), valid for
   * at least 10 minutes; null until the worker made it.
   */
  thumbUrl: z.url().nullable(),
  status: mediaStatusSchema,
  /** Message shown in the UI when `status` is `error`. */
  error: z.string().nullable(),
  createdAt: timestampSchema,
});
export type Media = z.infer<typeof mediaSchema>;

/**
 * Order of a folder's grid: `date`, the newest first (`takenAt`, then id), or
 * `name`, A to Z in natural order (« IMG_2 » before « IMG_10 », case and
 * accents ignored).
 */
export const mediaSorts = ["date", "name"] as const;
export const mediaSortSchema = z.enum(mediaSorts);
export type MediaSort = z.infer<typeof mediaSortSchema>;
export const DEFAULT_MEDIA_SORT: MediaSort = "date";

/**
 * Query string of `GET /folders/:id/media` (`?sort=&cursor=&limit=`). A
 * cursor only continues the order it was given for.
 */
export const folderMediaQuerySchema = cursorQuerySchema.extend({
  sort: mediaSortSchema.default(DEFAULT_MEDIA_SORT),
});
export type FolderMediaQuery = z.infer<typeof folderMediaQuerySchema>;

/** Response of `GET /folders/:id/media`, in the order asked. */
export const mediaPageSchema = cursorPageSchema(mediaSchema);
export type MediaPage = z.infer<typeof mediaPageSchema>;

/**
 * Lifetime of the signed URLs of the media files. The API signs them for a
 * time window of `SIGNED_URL_WINDOW_S`, so that the same file keeps the same
 * URL (and the browser's cache) for that long: a URL handed out is valid for
 * between 10 and 15 minutes.
 */
export const SIGNED_URL_TTL_S = 15 * 60;
export const SIGNED_URL_WINDOW_S = 5 * 60;

/**
 * A derivative of a media, served by a short-lived signed URL.
 * The S3 key stays server-side.
 */
export const mediaVariantSchema = z.object({
  kind: variantKindSchema,
  url: z.url(),
  mime: z.string().min(1),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  sizeBytes: z.number().int().nonnegative().nullable(),
});
export type MediaVariant = z.infer<typeof mediaVariantSchema>;

/**
 * Variants `GET /media/:id` signs: the pictures. The HLS playlists are left
 * to the video player (US-19), which needs them rewritten with signed URLs.
 */
export const imageVariantKinds = [
  "thumb",
  "preview_avif",
  "preview_webp",
  "poster",
] as const satisfies readonly VariantKind[];

/** Media on each side of the one asked, in `GET /media/:id` (the viewer's film strip). */
export const MEDIA_SIBLINGS = 4;

/** Query string of `GET /media/:id`: the order of the grid it is opened from. */
export const mediaDetailQuerySchema = z.object({
  sort: mediaSortSchema.default(DEFAULT_MEDIA_SORT),
});
export type MediaDetailQuery = z.infer<typeof mediaDetailQuerySchema>;

/**
 * Where a media sits in its folder's grid, in the order asked: its position
 * (0-based) among the folder's `total` media, and up to `MEDIA_SIBLINGS`
 * media before and after it, the nearest first in both lists.
 */
export const mediaSiblingsSchema = z.object({
  sort: mediaSortSchema,
  index: z.number().int().nonnegative(),
  total: z.number().int().positive(),
  previous: z.array(mediaSchema).max(MEDIA_SIBLINGS),
  next: z.array(mediaSchema).max(MEDIA_SIBLINGS),
});
export type MediaSiblings = z.infer<typeof mediaSiblingsSchema>;

/**
 * Response of `GET /media/:id?sort=`: the media, its EXIF, location, its
 * picture variants with signed URLs, and its neighbors in the grid.
 */
export const mediaDetailSchema = mediaSchema.extend({
  exif: z.record(z.string(), z.unknown()).nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  variants: z.array(mediaVariantSchema),
  siblings: mediaSiblingsSchema,
});
export type MediaDetail = z.infer<typeof mediaDetailSchema>;
