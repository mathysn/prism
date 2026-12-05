import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, media } from "@prism/db";
import type { MediaProgress } from "@prism/shared";
import { eq } from "drizzle-orm";
import { processPhoto } from "../photos/process-photo";
import { type MediaStorage, derivedKey } from "../storage/media-storage";
import type { VideoTools } from "../videos/encode";
import { processVideo } from "./process-video";
import { upsertVariants } from "./variants";

export interface MediaJobDeps {
  db: Db;
  storage: MediaStorage;
  /** Time zone of the EXIF dates that carry no offset. */
  timeZone: string;
  /** ffmpeg, given to the `video` queue's worker only: the others leave videos alone. */
  video?: VideoTools | undefined;
}

/** What a job gives its media's processing besides the id. */
export interface MediaJobContext {
  /** Stops the run (the worker shuts down): ffmpeg is killed, nothing is marked. */
  signal?: AbortSignal | undefined;
  /** Progress of a video, published for the UI. */
  onProgress?: ((progress: MediaProgress) => Promise<void>) | undefined;
}

/**
 * `ready`: derivatives written. `skipped`: a video reached a worker without
 * ffmpeg, left `pending` for the `video` queue. `missing`: the media was
 * deleted before its turn (or during it).
 */
export type MediaJobOutcome = "ready" | "skipped" | "missing";

/** Progress a photo reports: started, original downloaded, derivatives encoded. */
export const PHOTO_STEPS = { start: 0, downloaded: 20, encoded: 85 } as const;

/**
 * Processes one media: reads its original, writes its derivatives under
 * `{mediaId}/{kind}` in the derived bucket, then stores what it learnt and
 * marks it `ready`. Photos here, in one transaction; videos in
 * `processVideo`. Idempotent: a second run overwrites the same objects and
 * rows. The original is only read.
 */
export async function processMedia(
  deps: MediaJobDeps,
  mediaId: string,
  context: MediaJobContext = {},
): Promise<MediaJobOutcome> {
  const { db, storage } = deps;
  const [row] = await db.select().from(media).where(eq(media.id, mediaId));
  if (!row) return "missing";
  if (row.type === "video") {
    if (!deps.video) return "skipped";
    return processVideo({ ...deps, video: deps.video }, row, context);
  }

  await db.update(media).set({ status: "processing", error: null }).where(eq(media.id, mediaId));
  // A photo takes seconds (a large HEIC up to ten): a few steps for the UI.
  const step = (percent: number) =>
    context.onProgress?.({ percent, current: null, playable: false }) ?? Promise.resolve();

  const dir = await mkdtemp(join(tmpdir(), "prism-media-"));
  try {
    const originalPath = join(dir, "original");
    await step(PHOTO_STEPS.start);
    const { sha256 } = await storage.downloadOriginal(row.originalKey, originalPath);
    await step(PHOTO_STEPS.downloaded);
    const photo = await processPhoto(originalPath, { timeZone: deps.timeZone });
    await step(PHOTO_STEPS.encoded);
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
      await upsertVariants(
        tx,
        photo.variants.map((variant) => ({
          mediaId,
          kind: variant.kind,
          s3Key: derivedKey(mediaId, variant.kind),
          mime: variant.mime,
          width: variant.width,
          height: variant.height,
          sizeBytes: variant.body.length,
        })),
      );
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
