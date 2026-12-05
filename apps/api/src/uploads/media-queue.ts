import {
  MEDIA_JOB_OPTIONS,
  MEDIA_QUEUE_NAME,
  type MediaJob,
  type MediaType,
  PROCESS_MEDIA_JOB,
  VIDEO_QUEUE_NAME,
  mediaQueueName,
} from "@prism/shared";
import { Queue } from "bullmq";

/** Hands a media to the worker. Resolves once the job is stored in Redis. */
export type EnqueueMediaJob = (job: MediaJob, type: MediaType) => Promise<void>;

/**
 * Producer side of the `media` (photos) and `video` queues. The job id is the
 * media id, so a media is never queued twice. Without Redis the call fails at
 * once instead of holding the upload's last request.
 */
export function createMediaQueue(redisUrl: string) {
  const queues = new Map(
    [MEDIA_QUEUE_NAME, VIDEO_QUEUE_NAME].map((name) => {
      const queue = new Queue<MediaJob, unknown, typeof PROCESS_MEDIA_JOB>(name, {
        connection: { url: redisUrl, enableOfflineQueue: false },
        defaultJobOptions: MEDIA_JOB_OPTIONS,
      });
      // Connection errors surface on `add`; this only keeps them out of the
      // unhandled-error path while Redis restarts.
      queue.on("error", (error) => {
        console.error(`[api] ${name} queue:`, error.message);
      });
      return [name, queue] as const;
    }),
  );
  const enqueue: EnqueueMediaJob = async (job, type) => {
    const queue = queues.get(mediaQueueName(type));
    if (!queue) throw new Error(`No queue for ${type}`);
    await queue.add(PROCESS_MEDIA_JOB, job, { jobId: job.mediaId });
  };
  return {
    enqueue,
    close: async () => {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    },
  };
}
