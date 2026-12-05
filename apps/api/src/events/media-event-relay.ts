import { type Db, media } from "@prism/db";
import { type MediaStatus, idSchema, mediaProgressSchema } from "@prism/shared";
import { eq } from "drizzle-orm";
import type { EventHub } from "./event-hub";

/** Where a media's events go: its owner, and its folder for the front's caches. */
interface MediaTarget {
  ownerId: string;
  folderId: string;
}

/** Media whose target is kept between their events (a video sends hundreds of progress events). */
const TARGET_CACHE_SIZE = 500;

/** What happened to a media's job, as BullMQ's queue events tell it. */
export type MediaJobEvent =
  | { kind: "waiting" | "active" | "completed" | "failed"; mediaId: string }
  | { kind: "progress"; mediaId: string; data: unknown };

/**
 * Turns the BullMQ events of the `media` and `video` queues into server
 * events for the media's owner. The status is read back from the database,
 * which the worker updates before its job ends: `media.status` carries the
 * truth (a failed attempt that will be retried stays `processing`; the last
 * one is `error` with its message). `active` is sent as `processing` at once,
 * since the worker marks the row a moment later. Events of one media are
 * handled in order, so a slow read never puts an old status after a new one.
 */
export function createMediaEventRelay({ db, hub }: { db: Db; hub: EventHub }) {
  const targets = new Map<string, MediaTarget>();
  const chains = new Map<string, Promise<void>>();

  function remember(mediaId: string, target: MediaTarget) {
    targets.delete(mediaId);
    targets.set(mediaId, target);
    if (targets.size > TARGET_CACHE_SIZE) {
      const oldest = targets.keys().next().value;
      if (oldest !== undefined) targets.delete(oldest);
    }
  }

  async function readRow(mediaId: string) {
    const [row] = await db
      .select({
        ownerId: media.ownerId,
        folderId: media.folderId,
        status: media.status,
        error: media.error,
      })
      .from(media)
      .where(eq(media.id, mediaId));
    if (row) remember(mediaId, { ownerId: row.ownerId, folderId: row.folderId });
    else targets.delete(mediaId);
    return row;
  }

  async function sendStatus(mediaId: string, forced?: MediaStatus) {
    const row = await readRow(mediaId);
    if (!row) return;
    const status = forced ?? row.status;
    hub.publish(row.ownerId, {
      type: "media.status",
      mediaId,
      folderId: row.folderId,
      status,
      error: status === "error" ? row.error : null,
    });
    if (status === "ready" || status === "error") targets.delete(mediaId);
  }

  async function sendProgress(mediaId: string, data: unknown) {
    const progress = mediaProgressSchema.safeParse(data);
    if (!progress.success) return;
    const target = targets.get(mediaId) ?? (await readRow(mediaId));
    if (!target) return;
    hub.publish(target.ownerId, {
      type: "media.progress",
      mediaId,
      folderId: target.folderId,
      ...progress.data,
    });
  }

  function run(event: MediaJobEvent): Promise<void> {
    switch (event.kind) {
      case "active":
        return sendStatus(event.mediaId, "processing");
      case "progress":
        return sendProgress(event.mediaId, event.data);
      default:
        return sendStatus(event.mediaId);
    }
  }

  /**
   * Handles one queue event. Resolves when it is published (or dropped);
   * never rejects: a failed read is logged and the next event carries on.
   */
  function handle(event: MediaJobEvent): Promise<void> {
    // The job id is the media id; any other job is not ours.
    if (!idSchema.safeParse(event.mediaId).success) return Promise.resolve();
    if (hub.size === 0) {
      if (event.kind !== "progress") targets.delete(event.mediaId);
      return Promise.resolve();
    }
    const previous = chains.get(event.mediaId) ?? Promise.resolve();
    const next = previous
      .then(() => run(event))
      .catch((error: unknown) => {
        console.error(`[api] event of media ${event.mediaId} not relayed:`, error);
      });
    chains.set(event.mediaId, next);
    void next.finally(() => {
      if (chains.get(event.mediaId) === next) chains.delete(event.mediaId);
    });
    return next;
  }

  return { handle };
}

export type MediaEventRelay = ReturnType<typeof createMediaEventRelay>;
