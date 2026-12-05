import { media } from "@prism/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REQUEUE_GRACE_MS, requeuePendingPhotos } from "./requeue-pending";
import { createMediaTestEnv } from "./testing/media-fixtures";

let t: Awaited<ReturnType<typeof createMediaTestEnv>>;
beforeEach(async () => {
  t = await createMediaTestEnv();
});
afterEach(async () => {
  await t.client.close();
});

describe("requeuePendingPhotos", () => {
  it("queues the photos left pending or processing, not the recent, done or video ones", async () => {
    const old = new Date(Date.now() - 2 * REQUEUE_GRACE_MS);
    const pending = await t.addUploaded("rotated.jpg", { createdAt: old });
    const processing = await t.addUploaded("photo.heic", { createdAt: old, status: "processing" });
    await t.addUploaded("no-exif.png", { createdAt: old, status: "ready" });
    await t.addUploaded(
      { name: "bad.jpg", bytes: Buffer.from("x") },
      { createdAt: old, status: "error" },
    );
    await t.addUploaded(
      { name: "clip.mp4", bytes: Buffer.from("x") },
      { createdAt: old, type: "video" },
    );
    const recent = await t.addUploaded({ name: "new.jpg", bytes: Buffer.from("x") });

    const queued: string[] = [];
    const count = await requeuePendingPhotos(t.db, (id) => {
      queued.push(id);
      return Promise.resolve();
    });
    expect(count).toBe(2);
    expect(queued.sort()).toEqual([pending.id, processing.id].sort());
    expect(queued).not.toContain(recent.id);
    // Only queued: statuses are the worker's business.
    const [row] = await t.db.select().from(media).where(eq(media.id, pending.id));
    expect(row?.status).toBe("pending");
  });
});
