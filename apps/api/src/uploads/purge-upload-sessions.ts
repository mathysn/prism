import { ABANDONED_UPLOAD_AFTER_MS } from "@prism/shared";
import { type DataStore, ERRORS } from "@tus/utils";
import type { Db } from "../db/client";
import { deleteUploadSessions, listStaleUploadSessions } from "../db/upload-sessions";

/** Sessions handled per query, so that a big backlog never loads at once. */
const BATCH_SIZE = 200;

export interface PurgeResult {
  /** Unfinished uploads whose bytes were dropped. */
  abandoned: number;
  /** Finished or cancelled uploads whose session was no longer needed. */
  ended: number;
  /** Abandoned uploads left for the next run (storage error). */
  failed: number;
}

function isNotFound(error: unknown): boolean {
  return error === ERRORS.FILE_NOT_FOUND;
}

/**
 * Cleans `upload_sessions` (US-12): an upload still `uploading` that no
 * request touched for 7 days is abandoned, its bytes go from the store (S3
 * multipart upload, `.info`, `.part`) and its session from the table; the
 * session of a finished or cancelled upload goes after the same delay (the
 * media, or nothing, is all that is left of it). Idempotent: bytes already
 * gone are not an error, and a storage failure keeps the session for the
 * next run.
 */
export async function purgeUploadSessions(deps: {
  db: Db;
  datastore: DataStore;
  now?: Date;
}): Promise<PurgeResult> {
  const { db, datastore } = deps;
  const before = new Date((deps.now ?? new Date()).getTime() - ABANDONED_UPLOAD_AFTER_MS);
  const result: PurgeResult = { abandoned: 0, ended: 0, failed: 0 };

  const skipped = new Set<string>();
  for (;;) {
    const sessions = (
      await listStaleUploadSessions(db, {
        statuses: ["uploading"],
        before,
        limit: BATCH_SIZE + skipped.size,
      })
    ).filter((session) => !skipped.has(session.tusId));
    if (sessions.length === 0) break;
    const removed: string[] = [];
    for (const session of sessions) {
      try {
        await datastore.remove(session.tusId);
        removed.push(session.tusId);
      } catch (error) {
        if (isNotFound(error)) {
          removed.push(session.tusId);
          continue;
        }
        console.error(`[api] abandoned upload ${session.tusId} not removed:`, error);
        skipped.add(session.tusId);
        result.failed += 1;
      }
    }
    result.abandoned += await deleteUploadSessions(db, removed);
  }

  for (;;) {
    const sessions = await listStaleUploadSessions(db, {
      statuses: ["completed", "failed"],
      before,
      limit: BATCH_SIZE,
    });
    if (sessions.length === 0) break;
    result.ended += await deleteUploadSessions(
      db,
      sessions.map((session) => session.tusId),
    );
  }
  return result;
}
