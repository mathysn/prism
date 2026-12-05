import { type Db, media } from "@prism/db";
import type { MediaType } from "@prism/shared";
import { and, inArray, lt } from "drizzle-orm";

/** A media this recent may still be on its way to the queue: left alone. */
export const REQUEUE_GRACE_MS = 60_000;
/** How often the worker looks for media without a job. */
export const REQUEUE_EVERY_MS = 5 * 60_000;

/**
 * Queues again the media left `pending` or `processing`: Redis was down when
 * their upload ended, their job was lost, or they are videos uploaded before
 * the video queue existed. The job id is the media id, so a media whose job
 * still waits or runs is not queued twice.
 */
export async function requeuePendingMedia(
  db: Db,
  enqueue: (mediaId: string, type: MediaType) => Promise<void>,
  now = new Date(),
): Promise<number> {
  const rows = await db
    .select({ id: media.id, type: media.type })
    .from(media)
    .where(
      and(
        inArray(media.status, ["pending", "processing"]),
        lt(media.createdAt, new Date(now.getTime() - REQUEUE_GRACE_MS)),
      ),
    );
  for (const row of rows) await enqueue(row.id, row.type);
  return rows.length;
}
