import {
  MEDIA_JOB_OPTIONS,
  MEDIA_QUEUE_NAME,
  type MediaJob,
  type MediaProgress,
  PROCESS_MEDIA_JOB,
  VIDEO_QUEUE_NAME,
  mediaQueueName,
} from "@prism/shared";
import { Queue, WaitingError, Worker } from "bullmq";
import type { MediaJobDeps, MediaJobOutcome } from "./process-media";
import { REQUEUE_EVERY_MS, requeuePendingMedia } from "./requeue-pending";
import { runMediaJob } from "./run-media-job";

type MediaQueue = Queue<MediaJob, MediaJobOutcome, typeof PROCESS_MEDIA_JOB>;

/**
 * One consumer: `concurrency` jobs at a time. Its running jobs are stopped at
 * `close` (ffmpeg killed) and put back in the queue, without counting as an
 * attempt: a long transcode does not hold the shutdown.
 */
function startConsumer(
  name: string,
  deps: MediaJobDeps,
  options: { redisUrl: string; concurrency: number },
) {
  const running = new Set<AbortController>();
  const worker = new Worker<MediaJob, MediaJobOutcome, typeof PROCESS_MEDIA_JOB>(
    name,
    async (job, token) => {
      const controller = new AbortController();
      running.add(controller);
      try {
        return await runMediaJob(deps, job, {
          signal: controller.signal,
          onProgress: (progress: MediaProgress) => job.updateProgress(progress),
        });
      } catch (error) {
        if (controller.signal.aborted) {
          await job.moveToWait(token);
          throw new WaitingError();
        }
        throw error;
      } finally {
        running.delete(controller);
      }
    },
    { connection: { url: options.redisUrl }, concurrency: options.concurrency },
  );
  worker.on("completed", (job, outcome) => {
    console.log(`[worker] ${name} ${job.data.mediaId}: ${outcome}`);
  });
  worker.on("failed", (job, error) => {
    const attempt = job ? `attempt ${String(job.attemptsMade)}` : "";
    console.error(
      `[worker] ${name} ${job?.data.mediaId ?? "?"} failed (${attempt}):`,
      error.message,
    );
  });
  worker.on("error", (error) => {
    console.error(`[worker] ${name} worker:`, error.message);
  });
  return {
    close: async () => {
      for (const controller of running) controller.abort(new Error("Worker shutting down"));
      await worker.close();
    },
  };
}

/**
 * Consumers of the `media` queue (photos, `concurrency` at a time) and, when
 * ffmpeg is there, of the `video` queue (one at a time, also across worker
 * processes: a transcode takes the whole CPU or GPU). Plus a sweep that queues
 * again the media left without a job, at start and every 5 minutes.
 */
export function startMediaWorker(
  deps: MediaJobDeps,
  options: { redisUrl: string; concurrency: number },
) {
  const { video, ...photoDeps } = deps;
  const consumers = [startConsumer(MEDIA_QUEUE_NAME, photoDeps, options)];
  if (video) {
    consumers.push(
      startConsumer(VIDEO_QUEUE_NAME, { ...photoDeps, video }, { ...options, concurrency: 1 }),
    );
  }

  const queues = new Map<string, MediaQueue>(
    [MEDIA_QUEUE_NAME, VIDEO_QUEUE_NAME].map((name) => {
      const queue: MediaQueue = new Queue(name, {
        connection: { url: options.redisUrl, enableOfflineQueue: false },
        defaultJobOptions: MEDIA_JOB_OPTIONS,
      });
      queue.on("error", (error) => {
        console.error(`[worker] ${name} queue:`, error.message);
      });
      return [name, queue];
    }),
  );
  if (video) {
    queues
      .get(VIDEO_QUEUE_NAME)
      ?.setGlobalConcurrency(1)
      .catch((error: unknown) => {
        console.error("[worker] video queue concurrency not set:", error);
      });
  }

  const sweep = async () => {
    try {
      const count = await requeuePendingMedia(deps.db, async (mediaId, type) => {
        await queues
          .get(mediaQueueName(type))
          ?.add(PROCESS_MEDIA_JOB, { mediaId }, { jobId: mediaId });
      });
      if (count > 0) console.log(`[worker] ${String(count)} pending media checked into the queues`);
    } catch (error) {
      console.error("[worker] pending media not queued:", error);
    }
  };
  void sweep();
  const timer = setInterval(() => void sweep(), REQUEUE_EVERY_MS);

  return {
    close: async () => {
      clearInterval(timer);
      await Promise.allSettled([
        ...consumers.map((consumer) => consumer.close()),
        ...[...queues.values()].map((queue) => queue.close()),
      ]);
    },
  };
}
