import { type Db, media } from "@prism/db";
import { and, eq, inArray, lt } from "drizzle-orm";

/** A media this recent may still be on its way to the queue: left alone. */
export const REQUEUE_GRACE_MS = 60_000;
/** How often the worker looks for media without a job. */
export const REQUEUE_EVERY_MS = 5 * 60_000;

/**
 * Queues again the photos left `pending` or `processing`: Redis was down when
 * their upload ended, or their job was lost. The job id is the media id, so a
 * media whose job still waits or runs is not queued twice.
 */
export async function requeuePendingPhotos(
  db: Db,
  enqueue: (mediaId: string) => Promise<void>,
  now = new Date(),
): Promise<number> {
  const rows = await db
    .select({ id: media.id })
    .from(media)
    .where(
      and(
        eq(media.type, "photo"),
        inArray(media.status, ["pending", "processing"]),
        lt(media.createdAt, new Date(now.getTime() - REQUEUE_GRACE_MS)),
      ),
    );
  for (const row of rows) await enqueue(row.id);
  return rows.length;
}
