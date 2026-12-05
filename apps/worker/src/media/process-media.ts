import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, media, mediaVariants } from "@prism/db";
import { eq, sql } from "drizzle-orm";
import { processPhoto } from "../photos/process-photo";
import { type MediaStorage, derivedKey } from "../storage/media-storage";

export interface MediaJobDeps {
  db: Db;
  storage: MediaStorage;
  /** Time zone of the EXIF dates that carry no offset. */
  timeZone: string;
}

/**
 * `ready`: derivatives written. `skipped`: not a photo (videos: US-14), left
 * `pending`. `missing`: the media was deleted before its turn.
 */
export type MediaJobOutcome = "ready" | "skipped" | "missing";

/**
 * Processes one media: reads its original, writes its derivatives under
 * `{mediaId}/{kind}` in the derived bucket, then stores EXIF, size, blurhash
 * and variants and marks it `ready`, in one transaction. Idempotent: a second
 * run overwrites the same objects and rows. The original is only read.
 */
export async function processMedia(deps: MediaJobDeps, mediaId: string): Promise<MediaJobOutcome> {
  const { db, storage } = deps;
  const [row] = await db.select().from(media).where(eq(media.id, mediaId));
  if (!row) return "missing";
  if (row.type !== "photo") return "skipped";

  await db.update(media).set({ status: "processing", error: null }).where(eq(media.id, mediaId));

  const dir = await mkdtemp(join(tmpdir(), "prism-media-"));
  try {
    const originalPath = join(dir, "original");
    const { sha256 } = await storage.downloadOriginal(row.originalKey, originalPath);
    const photo = await processPhoto(originalPath, { timeZone: deps.timeZone });
    await Promise.all(
      photo.variants.map((variant) =>
        storage.putDerived(derivedKey(mediaId, variant.kind), variant.body, variant.mime),
      ),
    );

    const found = await db.transaction(async (tx) => {
      const updated = await tx
        .update(media)
        .set({
          width: photo.width,
          height: photo.height,
          // No EXIF date: keep the file's modification date (or upload date) set by the upload.
          ...(photo.takenAt ? { takenAt: photo.takenAt } : {}),
          exif: photo.exif,
          lat: photo.lat,
          lng: photo.lng,
          blurhash: photo.blurhash,
          sha256,
          status: "ready",
          error: null,
        })
        .where(eq(media.id, mediaId))
        .returning({ id: media.id });
      if (updated.length === 0) return false;
      await tx
        .insert(mediaVariants)
        .values(
          photo.variants.map((variant) => ({
            mediaId,
            kind: variant.kind,
            s3Key: derivedKey(mediaId, variant.kind),
            mime: variant.mime,
            width: variant.width,
            height: variant.height,
            sizeBytes: variant.body.length,
          })),
        )
        .onConflictDoUpdate({
          target: [mediaVariants.mediaId, mediaVariants.kind],
          set: {
            s3Key: sql`excluded.s3_key`,
            mime: sql`excluded.mime`,
            width: sql`excluded.width`,
            height: sql`excluded.height`,
            sizeBytes: sql`excluded.size_bytes`,
          },
        });
      return true;
    });
    return found ? "ready" : "missing";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Final failure: the media shows `error` and `message` in the grid. */
export async function markMediaFailed(db: Db, mediaId: string, message: string): Promise<void> {
  await db.update(media).set({ status: "error", error: message }).where(eq(media.id, mediaId));
}
