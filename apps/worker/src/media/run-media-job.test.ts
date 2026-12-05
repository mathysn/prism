import { createHash } from "node:crypto";
import { media, mediaVariants } from "@prism/db";
import { UnrecoverableError } from "bullmq";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PHOTO_STEPS } from "./process-media";
import { type MediaJobLike, MEDIA_ERROR_MESSAGES, runMediaJob } from "./run-media-job";
import { createMediaTestEnv } from "./testing/media-fixtures";

let t: Awaited<ReturnType<typeof createMediaTestEnv>>;
beforeEach(async () => {
  t = await createMediaTestEnv();
});
afterEach(async () => {
  await t.client.close();
});

/** A job as BullMQ hands it over: `attemptsMade` failed attempts before this one, 3 in all. */
const job = (mediaId: string, attemptsMade = 0): MediaJobLike => ({
  id: mediaId,
  data: { mediaId },
  attemptsMade,
  opts: { attempts: 3 },
});

async function mediaRow(id: string) {
  const [row] = await t.db.select().from(media).where(eq(media.id, id));
  return row;
}

async function variantsOf(id: string) {
  return t.db
    .select()
    .from(mediaVariants)
    .where(eq(mediaVariants.mediaId, id))
    .orderBy(mediaVariants.kind);
}

describe("runMediaJob", () => {
  it("reports a photo's progress in steps", async () => {
    const uploaded = await t.addUploaded("rotated.jpg");
    const steps: unknown[] = [];
    await runMediaJob(t.deps, job(uploaded.id), {
      onProgress: (progress) => {
        steps.push(progress);
        return Promise.resolve();
      },
    });
    expect(steps).toEqual(
      [PHOTO_STEPS.start, PHOTO_STEPS.downloaded, PHOTO_STEPS.encoded].map((percent) => ({
        percent,
        current: null,
        playable: false,
      })),
    );
  });

  it("stores EXIF, size, blurhash and three variants, then marks the photo ready", async () => {
    const uploaded = await t.addUploaded("rotated.jpg");
    await expect(runMediaJob(t.deps, job(uploaded.id))).resolves.toBe("ready");

    const row = await mediaRow(uploaded.id);
    const original = t.originals.get(uploaded.originalKey);
    expect(row).toMatchObject({
      status: "ready",
      error: null,
      width: 2000,
      height: 3000,
      sha256: createHash("sha256")
        .update(original ?? "")
        .digest("hex"),
    });
    expect(row?.exif).toMatchObject({ Make: "Canon", Model: "EOS R6", Orientation: 6 });
    expect(row?.takenAt.toISOString()).toBe("2024-07-14T16:32:05.250Z");
    expect(row?.lat).toBeCloseTo(48.8584, 4);
    expect(row?.lng).toBeCloseTo(2.2945, 4);
    expect(row?.blurhash).toHaveLength(28);

    const variants = await variantsOf(uploaded.id);
    expect(
      variants.map(({ kind, s3Key, mime, width, height }) => ({
        kind,
        s3Key,
        mime,
        width,
        height,
      })),
    ).toEqual([
      { kind: "thumb", s3Key: `${uploaded.id}/thumb`, mime: "image/webp", width: 400, height: 600 },
      {
        kind: "preview_avif",
        s3Key: `${uploaded.id}/preview_avif`,
        mime: "image/avif",
        width: 1365,
        height: 2048,
      },
      {
        kind: "preview_webp",
        s3Key: `${uploaded.id}/preview_webp`,
        mime: "image/webp",
        width: 1365,
        height: 2048,
      },
    ]);
    for (const variant of variants) {
      const object = t.derived.get(variant.s3Key);
      expect(object?.contentType).toBe(variant.mime);
      expect(object?.body.length).toBe(variant.sizeBytes);
    }
    // The original is only read.
    expect(t.originals.get(uploaded.originalKey)).toBe(original);
  });

  it("converts a HEIC", async () => {
    const uploaded = await t.addUploaded("photo.heic", { mime: "image/heic" });
    await runMediaJob(t.deps, job(uploaded.id));
    const row = await mediaRow(uploaded.id);
    expect(row).toMatchObject({ status: "ready", width: 1200, height: 900 });
    expect(row?.takenAt.toISOString()).toBe("2025-03-02T08:15:00.000Z");
    expect(await variantsOf(uploaded.id)).toHaveLength(3);
  });

  it("keeps the date given by the upload when the photo has no EXIF date", async () => {
    const uploaded = await t.addUploaded("no-exif.png", { mime: "image/png" });
    await runMediaJob(t.deps, job(uploaded.id));
    const row = await mediaRow(uploaded.id);
    expect(row).toMatchObject({ status: "ready", width: 800, height: 500, exif: null, lat: null });
    expect(row?.takenAt.toISOString()).toBe("2026-01-10T10:00:00.000Z");
  });

  it("is idempotent: a second run rewrites the same objects and rows", async () => {
    const uploaded = await t.addUploaded("rotated.jpg");
    await runMediaJob(t.deps, job(uploaded.id));
    const first = { row: await mediaRow(uploaded.id), variants: await variantsOf(uploaded.id) };
    await expect(runMediaJob(t.deps, job(uploaded.id))).resolves.toBe("ready");
    expect(await mediaRow(uploaded.id)).toEqual(first.row);
    expect(await variantsOf(uploaded.id)).toEqual(first.variants);
    expect(t.derived.size).toBe(3);
  });

  it("leaves videos pending for their own pipeline", async () => {
    const uploaded = await t.addUploaded(
      { name: "clip.mp4", bytes: Buffer.from("video") },
      {
        type: "video",
        mime: "video/mp4",
      },
    );
    await expect(runMediaJob(t.deps, job(uploaded.id))).resolves.toBe("skipped");
    expect((await mediaRow(uploaded.id))?.status).toBe("pending");
    expect(t.derived.size).toBe(0);
  });

  it("does nothing for a media deleted before its turn", async () => {
    await expect(runMediaJob(t.deps, job(crypto.randomUUID()))).resolves.toBe("missing");
  });

  it("retries a failure, then marks the photo in error at the last attempt", async () => {
    const uploaded = await t.addUploaded("rotated.jpg");
    t.originals.delete(uploaded.originalKey);

    await expect(runMediaJob(t.deps, job(uploaded.id, 0))).rejects.toThrow(/Original not found/);
    expect(await mediaRow(uploaded.id)).toMatchObject({ status: "processing", error: null });
    await expect(runMediaJob(t.deps, job(uploaded.id, 1))).rejects.toThrow(/Original not found/);
    expect((await mediaRow(uploaded.id))?.status).toBe("processing");

    const last = runMediaJob(t.deps, job(uploaded.id, 2));
    await expect(last).rejects.toThrow(/Original not found/);
    await expect(last).rejects.not.toBeInstanceOf(UnrecoverableError);
    expect(await mediaRow(uploaded.id)).toMatchObject({
      status: "error",
      error: MEDIA_ERROR_MESSAGES.missing,
    });
    expect(await variantsOf(uploaded.id)).toEqual([]);
  });

  it("fails at once on a file that is not an image", async () => {
    const uploaded = await t.addUploaded({ name: "broken.jpg", bytes: Buffer.from("not a photo") });
    await expect(runMediaJob(t.deps, job(uploaded.id, 0))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(await mediaRow(uploaded.id)).toMatchObject({
      status: "error",
      error: MEDIA_ERROR_MESSAGES.unreadable,
    });
  });

  it("processes a photo again after an error (Relancer)", async () => {
    const uploaded = await t.addUploaded("no-exif.png");
    await t.db.update(media).set({ status: "error", error: "x" }).where(eq(media.id, uploaded.id));
    await runMediaJob(t.deps, job(uploaded.id));
    expect(await mediaRow(uploaded.id)).toMatchObject({ status: "ready", error: null });
  });

  it("refuses a malformed payload without retrying", async () => {
    await expect(
      runMediaJob(t.deps, { id: "1", data: { mediaId: "nope" }, attemptsMade: 0, opts: {} }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
