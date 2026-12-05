import {
  MEDIA_JOB_OPTIONS,
  MEDIA_QUEUE_NAME,
  type MediaJob,
  type MediaProgress,
  type MediaType,
  PROCESS_MEDIA_JOB,
  VIDEO_QUEUE_NAME,
  mediaProgressSchema,
  mediaQueueName,
} from "@prism/shared";
import { Queue } from "bullmq";

/** Hands a media to the worker. Resolves once the job is stored in Redis. */
export type EnqueueMediaJob = (job: MediaJob, type: MediaType) => Promise<void>;

/** What the processing routes ask of the queues (US-15). */
export interface MediaJobs {
  /**
   * Queues a failed media again (« Relancer »): its failed job, kept a week
   * under the same id, is dropped first, so the new one gets its 3 attempts.
   * A job still waiting or running is left as it is.
   */
  requeue: EnqueueMediaJob;
  /** Last progress reported by the jobs of these media (running ones only). */
  progressOf: (media: { id: string; type: MediaType }[]) => Promise<Map<string, MediaProgress>>;
}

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
  const queueOf = (type: MediaType) => {
    const queue = queues.get(mediaQueueName(type));
    if (!queue) throw new Error(`No queue for ${type}`);
    return queue;
  };
  const enqueue: EnqueueMediaJob = async (job, type) => {
    await queueOf(type).add(PROCESS_MEDIA_JOB, job, { jobId: job.mediaId });
  };
  const requeue: EnqueueMediaJob = async (job, type) => {
    const previous = await queueOf(type).getJob(job.mediaId);
    if (previous) {
      const state = await previous.getState();
      if (state !== "failed" && state !== "completed") return;
      await previous.remove();
    }
    await enqueue(job, type);
  };
  const progressOf: MediaJobs["progressOf"] = async (media) => {
    const found = new Map<string, MediaProgress>();
    await Promise.all(
      media.map(async ({ id, type }) => {
        const job = await queueOf(type).getJob(id);
        const progress = mediaProgressSchema.safeParse(job?.progress);
        if (progress.success) found.set(id, progress.data);
      }),
    );
    return found;
  };
  return {
    enqueue,
    requeue,
    progressOf,
    close: async () => {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    },
  };
}
