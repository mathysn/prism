import { Queue, Worker } from "bullmq";
import type { PurgeResult } from "./purge-upload-sessions";

/** Queue of the API's own scheduled chores (the media worker never reads it). */
export const MAINTENANCE_QUEUE_NAME = "maintenance";
export const PURGE_UPLOAD_SESSIONS_JOB = "purge-upload-sessions";
/** How often abandoned uploads are looked for: they are dropped 7 days after their last request. */
export const PURGE_UPLOAD_SESSIONS_EVERY_MS = 6 * 3600 * 1000;

/**
 * Schedules the purge of abandoned uploads (US-12) as a BullMQ job scheduler:
 * one run every 6 hours whatever the number of API restarts, and the API
 * consumes it, since it owns the tus store and the sessions. Without Redis
 * nothing runs and the error is logged; the next start schedules again.
 */
export function startUploadCleanup(redisUrl: string, purge: () => Promise<PurgeResult>) {
  const connection = { url: redisUrl };
  const queue = new Queue(MAINTENANCE_QUEUE_NAME, {
    connection: { ...connection, enableOfflineQueue: false },
    defaultJobOptions: { removeOnComplete: 20, removeOnFail: 50 },
  });
  queue.on("error", (error) => {
    console.error("[api] maintenance queue:", error.message);
  });
  const worker = new Worker(
    MAINTENANCE_QUEUE_NAME,
    async (job) => {
      if (job.name !== PURGE_UPLOAD_SESSIONS_JOB) return;
      const result = await purge();
      if (result.abandoned + result.ended + result.failed > 0) {
        console.log(
          `[api] upload sessions purged: ${String(result.abandoned)} abandoned, ${String(result.ended)} ended, ${String(result.failed)} left for later`,
        );
      }
    },
    { connection, concurrency: 1 },
  );
  worker.on("error", (error) => {
    console.error("[api] maintenance worker:", error.message);
  });
  queue
    .upsertJobScheduler(
      PURGE_UPLOAD_SESSIONS_JOB,
      { every: PURGE_UPLOAD_SESSIONS_EVERY_MS },
      { name: PURGE_UPLOAD_SESSIONS_JOB },
    )
    .catch((error: unknown) => {
      console.error("[api] purge of abandoned uploads not scheduled:", error);
    });
  return {
    close: async () => {
      await Promise.allSettled([worker.close(), queue.close()]);
    },
  };
}
