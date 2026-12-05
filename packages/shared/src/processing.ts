import { z } from "zod";
import { mediaProgressSchema } from "./jobs";
import { mediaStatusSchema, mediaTypeSchema } from "./media";
import { idSchema, timestampSchema } from "./primitives";

/**
 * Live processing (US-15): the `GET /events` stream, the « Traitements »
 * panel (`GET /media/processing`) and « Relancer » (`POST /media/:id/retry`).
 */

/** Server-Sent Events stream of the signed-in user (`serverEventSchema`). */
export const EVENTS_PATH = "/events";
/** The stream sends a comment this often, so proxies (Cloudflare: 100 s) keep it open. */
export const EVENTS_HEARTBEAT_MS = 25_000;
/** Delay the browser waits before reconnecting a dropped stream (SSE `retry:`). */
export const EVENTS_RETRY_MS = 3_000;

export const PROCESSING_PATH = "/media/processing";
export function mediaRetryPath(mediaId: string): string {
  return `/media/${encodeURIComponent(mediaId)}/retry`;
}

/** Rows the panel lists, at most: the counts give the rest. */
export const PROCESSING_ACTIVE_LIMIT = 20;
export const PROCESSING_ERRORS_LIMIT = 50;

/** A media of the panel: waiting, running or failed. */
export const processingItemSchema = z.object({
  id: idSchema,
  folderId: idSchema,
  /** Name of its folder; null for the user's root (« Mes photos »). */
  folderName: z.string().nullable(),
  type: mediaTypeSchema,
  filename: z.string().min(1),
  status: mediaStatusSchema,
  /** Message of a media in `error`, null otherwise. */
  error: z.string().nullable(),
  /** Progress of a running video (or photo), null while waiting or unknown. */
  progress: mediaProgressSchema.nullable(),
  createdAt: timestampSchema,
});
export type ProcessingItem = z.infer<typeof processingItemSchema>;

/**
 * Response of `GET /media/processing`: how many media wait, run or failed,
 * the running ones then the waiting ones in queue order (at most
 * `PROCESSING_ACTIVE_LIMIT`), and the failed ones, newest first (at most
 * `PROCESSING_ERRORS_LIMIT`).
 */
export const processingSummarySchema = z.object({
  pendingCount: z.number().int().nonnegative(),
  processingCount: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
  active: z.array(processingItemSchema),
  errors: z.array(processingItemSchema),
});
export type ProcessingSummary = z.infer<typeof processingSummarySchema>;
