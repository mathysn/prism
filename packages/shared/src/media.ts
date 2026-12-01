import { z } from "zod";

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

export const variantKinds = [
  "thumb",
  "preview",
  "poster",
  "hls_360p",
  "hls_720p",
  "hls_1080p",
  "hls_master",
] as const;
export const variantKindSchema = z.enum(variantKinds);
export type VariantKind = z.infer<typeof variantKindSchema>;

export const uploadStatuses = ["uploading", "completed", "failed"] as const;
export const uploadStatusSchema = z.enum(uploadStatuses);
export type UploadStatus = z.infer<typeof uploadStatusSchema>;
