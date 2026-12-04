import { z } from "zod";
import { idSchema } from "./primitives";

/**
 * BullMQ contract between the API (producer) and the worker (consumer).
 * An upload that ends adds one `process` job to the `media` queue; the worker
 * reads the media row and its original, and writes the derivatives (US-13).
 */

export const MEDIA_QUEUE_NAME = "media";
export const PROCESS_MEDIA_JOB = "process";

/** Attempts of a media job, then the media goes to `error`. */
export const MEDIA_JOB_ATTEMPTS = 3;
/** First retry delay, doubled at each attempt (5 s, 10 s). */
export const MEDIA_JOB_BACKOFF_MS = 5_000;

/** Payload of a media job. The job id is the media id: adding it twice is a no-op. */
export const mediaJobSchema = z.object({ mediaId: idSchema });
export type MediaJob = z.infer<typeof mediaJobSchema>;
