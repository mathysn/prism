import { z } from "zod";
import { type MediaType, variantKindSchema } from "./media";
import { idSchema } from "./primitives";

/**
 * BullMQ contract between the API (producer) and the worker (consumer).
 * An upload that ends adds one `process` job: photos to the `media` queue,
 * videos to the `video` queue, which the worker runs one at a time (a
 * transcode takes the whole CPU or GPU). The worker reads the media row and
 * its original, and writes the derivatives (photos: US-13, videos: US-14).
 */

export const MEDIA_QUEUE_NAME = "media";
export const VIDEO_QUEUE_NAME = "video";
export const PROCESS_MEDIA_JOB = "process";

/** Queue of a media's job, by its type. */
export function mediaQueueName(type: MediaType): string {
  return type === "video" ? VIDEO_QUEUE_NAME : MEDIA_QUEUE_NAME;
}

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

/**
 * Progress of a video job, published with BullMQ's `job.updateProgress`: the
 * API reads it from the queue events (or from the job, for a page opened
 * mid-way) and relays it as `media.progress` (US-15).
 */
export const mediaProgressSchema = z.object({
  /** Whole job, 0 to 100, every rendition weighted by its cost. */
  percent: z.number().int().min(0).max(100),
  /** Rendition being encoded; null while the video is probed and its poster made. */
  current: variantKindSchema.nullable(),
  /** The master playlist lists at least one rendition: the video can be played. */
  playable: z.boolean(),
});
export type MediaProgress = z.infer<typeof mediaProgressSchema>;
