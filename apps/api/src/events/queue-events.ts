import { MEDIA_QUEUE_NAME, VIDEO_QUEUE_NAME } from "@prism/shared";
import { QueueEvents } from "bullmq";
import type { MediaEventRelay } from "./media-event-relay";

/**
 * Listens to the events of the `media` and `video` queues (a Redis stream
 * written by BullMQ for every job change, including `job.updateProgress`)
 * and hands them to the relay. Without Redis it retries in the background;
 * the panel and the grids still show the statuses read from the database.
 */
export function startQueueEvents(redisUrl: string, relay: MediaEventRelay) {
  const listeners = [MEDIA_QUEUE_NAME, VIDEO_QUEUE_NAME].map((name) => {
    const events = new QueueEvents(name, { connection: { url: redisUrl } });
    events.on("waiting", ({ jobId }) => void relay.handle({ kind: "waiting", mediaId: jobId }));
    events.on("active", ({ jobId }) => void relay.handle({ kind: "active", mediaId: jobId }));
    events.on("progress", ({ jobId, data }) => {
      void relay.handle({ kind: "progress", mediaId: jobId, data });
    });
    events.on("completed", ({ jobId }) => void relay.handle({ kind: "completed", mediaId: jobId }));
    events.on("failed", ({ jobId }) => void relay.handle({ kind: "failed", mediaId: jobId }));
    events.on("error", (error) => {
      console.error(`[api] ${name} queue events:`, error.message);
    });
    return events;
  });
  return {
    close: async () => {
      await Promise.allSettled(listeners.map((events) => events.close()));
    },
  };
}
