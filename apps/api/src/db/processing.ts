import { type Db, type Media, folders, media } from "@prism/db";
import { type MediaStatus, PROCESSING_ACTIVE_LIMIT, PROCESSING_ERRORS_LIMIT } from "@prism/shared";
import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";

/** A media of the « Traitements » panel, with its folder's name (null for the root). */
export interface ProcessingRow {
  id: string;
  folderId: string;
  folderName: string | null;
  type: Media["type"];
  filename: string;
  status: MediaStatus;
  error: string | null;
  createdAt: Date;
}

export interface ProcessingRows {
  pendingCount: number;
  processingCount: number;
  errorCount: number;
  /** Running first, then waiting, oldest first (queue order). */
  active: ProcessingRow[];
  /** Newest first. */
  errors: ProcessingRow[];
}

const rowColumns = {
  id: media.id,
  folderId: media.folderId,
  folderName: folders.name,
  folderParentId: folders.parentId,
  type: media.type,
  filename: media.filename,
  status: media.status,
  error: media.error,
  createdAt: media.createdAt,
};

function toRow({
  folderParentId,
  folderName,
  ...row
}: {
  folderParentId: string | null;
  folderName: string;
} & Omit<ProcessingRow, "folderName">): ProcessingRow {
  return { ...row, folderName: folderParentId === null ? null : folderName };
}

/**
 * What the owner's « Traitements » panel shows: the media not ready yet
 * (counts by status, the running and waiting ones, the failed ones). Reads
 * the partial index of unfinished media only.
 */
export async function listProcessing(db: Db, ownerId: string): Promise<ProcessingRows> {
  const unfinished = and(eq(media.ownerId, ownerId), ne(media.status, "ready"));
  const [counts, active, errors] = await Promise.all([
    db
      .select({ status: media.status, total: count() })
      .from(media)
      .where(unfinished)
      .groupBy(media.status),
    db
      .select(rowColumns)
      .from(media)
      .innerJoin(folders, eq(folders.id, media.folderId))
      .where(and(unfinished, inArray(media.status, ["pending", "processing"])))
      // `processing` sorts before `pending`: the enum orders pending first.
      .orderBy(desc(media.status), asc(media.createdAt), asc(media.id))
      .limit(PROCESSING_ACTIVE_LIMIT),
    db
      .select(rowColumns)
      .from(media)
      .innerJoin(folders, eq(folders.id, media.folderId))
      .where(and(unfinished, eq(media.status, "error")))
      .orderBy(desc(media.createdAt), desc(media.id))
      .limit(PROCESSING_ERRORS_LIMIT),
  ]);
  const total = (status: MediaStatus) => counts.find((row) => row.status === status)?.total ?? 0;
  return {
    pendingCount: total("pending"),
    processingCount: total("processing"),
    errorCount: total("error"),
    active: active.map(toRow),
    errors: errors.map(toRow),
  };
}

/**
 * Puts a failed media back to `pending` (« Relancer »). Null when the media
 * is not the owner's or not in `error`: a media already queued again, or
 * ready, is left alone.
 */
export async function markMediaForRetry(
  db: Db,
  ownerId: string,
  mediaId: string,
): Promise<Media | null> {
  const [row] = await db
    .update(media)
    .set({ status: "pending", error: null })
    .where(and(eq(media.id, mediaId), eq(media.ownerId, ownerId), eq(media.status, "error")))
    .returning();
  return row ?? null;
}
