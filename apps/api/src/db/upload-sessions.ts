import type { UploadStatus } from "@prism/shared";
import { and, eq, inArray, lt } from "drizzle-orm";
import type { Db } from "./client";
import { type UploadSession, uploadSessions } from "./schema";

/**
 * Records a tus upload of `ownerId` into `folderId`, before its first byte;
 * `relativePath` is the file's path in a whole folder it came with (US-11).
 */
export async function createUploadSession(
  db: Db,
  input: { tusId: string; ownerId: string; folderId: string; relativePath?: string | null },
): Promise<void> {
  await db.insert(uploadSessions).values(input);
}

/** The owner's session of a tus upload; undefined for another account's. */
export async function findUploadSession(
  db: Db,
  ownerId: string,
  tusId: string,
): Promise<UploadSession | undefined> {
  const [session] = await db
    .select()
    .from(uploadSessions)
    .where(and(eq(uploadSessions.tusId, tusId), eq(uploadSessions.ownerId, ownerId)));
  return session;
}

/**
 * The owner's session of a tus upload, marked as active now (`updated_at`):
 * an upload resumed or sent to is not abandoned. Undefined for another
 * account's.
 */
export async function touchUploadSession(
  db: Db,
  ownerId: string,
  tusId: string,
): Promise<UploadSession | undefined> {
  const [session] = await db
    .update(uploadSessions)
    .set({ updatedAt: new Date() })
    .where(and(eq(uploadSessions.tusId, tusId), eq(uploadSessions.ownerId, ownerId)))
    .returning();
  return session;
}

export async function setUploadSessionStatus(
  db: Db,
  tusId: string,
  status: UploadStatus,
): Promise<void> {
  await db.update(uploadSessions).set({ status }).where(eq(uploadSessions.tusId, tusId));
}

/** Sessions in `statuses` untouched since `before`, oldest first. */
export async function listStaleUploadSessions(
  db: Db,
  input: { statuses: readonly UploadStatus[]; before: Date; limit: number },
): Promise<UploadSession[]> {
  return await db
    .select()
    .from(uploadSessions)
    .where(
      and(
        inArray(uploadSessions.status, [...input.statuses]),
        lt(uploadSessions.updatedAt, input.before),
      ),
    )
    .orderBy(uploadSessions.updatedAt)
    .limit(input.limit);
}

/** Deletes sessions by tus id; returns how many went. */
export async function deleteUploadSessions(db: Db, tusIds: readonly string[]): Promise<number> {
  if (tusIds.length === 0) return 0;
  const deleted = await db
    .delete(uploadSessions)
    .where(inArray(uploadSessions.tusId, [...tusIds]))
    .returning({ tusId: uploadSessions.tusId });
  return deleted.length;
}
