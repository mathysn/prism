import {
  MEDIA_JOB_OPTIONS,
  MEDIA_QUEUE_NAME,
  type MediaJob,
  PROCESS_MEDIA_JOB,
} from "@prism/shared";
import { Queue, Worker } from "bullmq";
import type { MediaJobDeps, MediaJobOutcome } from "./process-media";
import { REQUEUE_EVERY_MS, requeuePendingPhotos } from "./requeue-pending";
import { runMediaJob } from "./run-media-job";

/**
 * Consumer of the `media` queue (filled by the API at the end of each upload),
 * plus a sweep that queues again the photos left without a job, at start and
 * every 5 minutes.
 */
export function startMediaWorker(
  deps: MediaJobDeps,
  options: { redisUrl: string; concurrency: number },
) {
  const connection = { url: options.redisUrl };
  const worker = new Worker<MediaJob, MediaJobOutcome, typeof PROCESS_MEDIA_JOB>(
    MEDIA_QUEUE_NAME,
    (job) => runMediaJob(deps, job),
    { connection, concurrency: options.concurrency },
  );
  worker.on("completed", (job, outcome) => {
    console.log(`[worker] media ${job.data.mediaId}: ${outcome}`);
  });
  worker.on("failed", (job, error) => {
    const attempt = job ? `attempt ${String(job.attemptsMade)}` : "";
    console.error(`[worker] media ${job?.data.mediaId ?? "?"} failed (${attempt}):`, error.message);
  });
  worker.on("error", (error) => {
    console.error("[worker] media worker:", error.message);
  });

  const queue = new Queue<MediaJob, MediaJobOutcome, typeof PROCESS_MEDIA_JOB>(MEDIA_QUEUE_NAME, {
    connection: { ...connection, enableOfflineQueue: false },
    defaultJobOptions: MEDIA_JOB_OPTIONS,
  });
  queue.on("error", (error) => {
    console.error("[worker] media queue:", error.message);
  });
  const sweep = async () => {
    try {
      const count = await requeuePendingPhotos(deps.db, async (mediaId) => {
        await queue.add(PROCESS_MEDIA_JOB, { mediaId }, { jobId: mediaId });
      });
      if (count > 0) console.log(`[worker] ${String(count)} pending photos checked into the queue`);
    } catch (error) {
      console.error("[worker] pending photos not queued:", error);
    }
  };
  void sweep();
  const timer = setInterval(() => void sweep(), REQUEUE_EVERY_MS);

  return {
    close: async () => {
      clearInterval(timer);
      await Promise.allSettled([worker.close(), queue.close()]);
    },
  };
}
