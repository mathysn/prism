import { z } from "zod";
import { cursorPageSchema } from "./pagination";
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
  status: mediaStatusSchema,
  /** Message shown in the UI when `status` is `error`. */
  error: z.string().nullable(),
  createdAt: timestampSchema,
});
export type Media = z.infer<typeof mediaSchema>;

/** Response of `GET /folders/:id/media`: the newest first (`takenAt`, then id). */
export const mediaPageSchema = cursorPageSchema(mediaSchema);
export type MediaPage = z.infer<typeof mediaPageSchema>;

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

/** Response of `GET /media/:id`: the media, its EXIF, location and variants. */
export const mediaDetailSchema = mediaSchema.extend({
  exif: z.record(z.string(), z.unknown()).nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  variants: z.array(mediaVariantSchema),
});
export type MediaDetail = z.infer<typeof mediaDetailSchema>;
