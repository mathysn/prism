import {
  MEDIA_JOB_ATTEMPTS,
  MEDIA_JOB_BACKOFF_MS,
  MEDIA_QUEUE_NAME,
  type MediaJob,
  PROCESS_MEDIA_JOB,
} from "@prism/shared";
import { Queue } from "bullmq";

/** Hands a media to the worker. Resolves once the job is stored in Redis. */
export type EnqueueMediaJob = (job: MediaJob) => Promise<void>;

/**
 * Producer side of the `media` queue. The job id is the media id, so a media
 * is never queued twice. Without Redis the call fails at once instead of
 * holding the upload's last request.
 */
export function createMediaQueue(redisUrl: string) {
  const queue = new Queue<MediaJob, unknown, typeof PROCESS_MEDIA_JOB>(MEDIA_QUEUE_NAME, {
    connection: { url: redisUrl, enableOfflineQueue: false },
    defaultJobOptions: {
      attempts: MEDIA_JOB_ATTEMPTS,
      backoff: { type: "exponential", delay: MEDIA_JOB_BACKOFF_MS },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  // Connection errors surface on `add`; this only keeps them out of the
  // unhandled-error path while Redis restarts.
  queue.on("error", (error) => {
    console.error("[api] media queue:", error.message);
  });
  const enqueue: EnqueueMediaJob = async (job) => {
    await queue.add(PROCESS_MEDIA_JOB, job, { jobId: job.mediaId });
  };
  return { enqueue, close: () => queue.close() };
}
