import { z } from "zod";
import { idSchema } from "./primitives";

/**
 * BullMQ contract between the API (producer) and the worker (consumer).
 * An upload that ends adds one `process` job to the `media` queue; the worker
 * reads the media row and its original, and writes the derivatives (photos: US-13, videos: US-14).
 */

export const MEDIA_QUEUE_NAME = "media";
export const PROCESS_MEDIA_JOB = "process";

/** Attempts of a media job, then the media goes to `error`. */
export const MEDIA_JOB_ATTEMPTS = 3;
/** First retry delay, doubled at each attempt (5 s, 10 s). */
export const MEDIA_JOB_BACKOFF_MS = 5_000;

/**
 * Options of every media job, for the API and for the worker that queues
 * pending media again. Completed jobs are dropped, so the same media can be
 * queued again later (« Relancer »); failed ones are kept a week to inspect.
 */
export const MEDIA_JOB_OPTIONS = {
  attempts: MEDIA_JOB_ATTEMPTS,
  backoff: { type: "exponential", delay: MEDIA_JOB_BACKOFF_MS },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 3600 },
} as const;

/** Payload of a media job. The job id is the media id: adding it twice is a no-op. */
export const mediaJobSchema = z.object({ mediaId: idSchema });
export type MediaJob = z.infer<typeof mediaJobSchema>;
