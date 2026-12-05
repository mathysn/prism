import { type Folder, media } from "@prism/db";
import {
  PROCESSING_ACTIVE_LIMIT,
  type ServerEvent,
  mediaRetryPath,
  mediaSchema,
  processingSummarySchema,
} from "@prism/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createFolder, ensureRootFolder } from "../db/folders";
import { createTestApp } from "../testing/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
type Status = "pending" | "processing" | "ready" | "error";

let t: TestApp;
let alice: { id: string; cookie: string; root: Folder };

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { id: user.id, cookie, root: await ensureRootFolder(t.db, user.id) };
});

function request(path: string, init: RequestInit = {}, cookie: string | null = alice.cookie) {
  return t.app.request(path, {
    ...init,
    headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: "http://localhost:5173" },
  });
}

let created = 0;
/** One media per status given, created a second apart in that order. */
async function addMedia(
  folder: Folder,
  statuses: Status[],
  extra: { type?: "photo" | "video"; error?: string } = {},
) {
  return t.db
    .insert(media)
    .values(
      statuses.map((status) => {
        created += 1;
        return {
          ownerId: folder.ownerId,
          folderId: folder.id,
          type: extra.type ?? "photo",
          filename: `IMG_${String(created)}.jpg`,
          sizeBytes: 1024,
          mime: "image/jpeg",
          originalKey: "test/original.jpg",
          status,
          error: status === "error" ? (extra.error ?? "Lecture impossible.") : null,
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, created)),
        };
      }),
    )
    .returning();
}

/** A single media with this status. */
async function addOne(folder: Folder, status: Status, extra: Parameters<typeof addMedia>[2] = {}) {
  const [row] = await addMedia(folder, [status], extra);
  if (!row) throw new Error("Media not inserted");
  return row;
}

async function summary(cookie?: string | null) {
  const response = await request("/media/processing", {}, cookie);
  expect(response.status).toBe(200);
  return processingSummarySchema.parse(await response.json());
}

describe("GET /media/processing", () => {
  it("requires a session", async () => {
    expect((await request("/media/processing", {}, null)).status).toBe(401);
  });

  it("counts the media by status and lists running, then waiting, then failed ones", async () => {
    const kyoto = await createFolder(t.db, {
      ownerId: alice.id,
      parentId: alice.root.id,
      name: "Kyoto",
    });
    const waiting = await addOne(alice.root, "pending");
    const running = await addOne(kyoto, "processing", { type: "video" });
    await addMedia(alice.root, ["ready", "ready"]);
    const olderError = await addOne(kyoto, "error");
    const newerError = await addOne(kyoto, "error");
    t.progress.set(running.id, { percent: 40, current: "hls_1080p", playable: true });

    const body = await summary();
    expect(body).toMatchObject({ pendingCount: 1, processingCount: 1, errorCount: 2 });
    expect(body.active.map((item) => item.id)).toEqual([running.id, waiting.id]);
    expect(body.active[0]).toMatchObject({
      folderName: "Kyoto",
      type: "video",
      status: "processing",
      progress: { percent: 40, current: "hls_1080p", playable: true },
    });
    // The root has no name of its own in the UI (« Mes photos »).
    expect(body.active[1]).toMatchObject({ folderName: null, progress: null });
    expect(body.errors.map((item) => item.id)).toEqual([newerError.id, olderError.id]);
    expect(body.errors[0]).toMatchObject({ error: "Lecture impossible.", status: "error" });
  });

  it("caps the lists, the counts give the rest", async () => {
    await addMedia(
      alice.root,
      Array.from({ length: PROCESSING_ACTIVE_LIMIT + 5 }, () => "pending"),
    );
    const body = await summary();
    expect(body.pendingCount).toBe(PROCESSING_ACTIVE_LIMIT + 5);
    expect(body.active).toHaveLength(PROCESSING_ACTIVE_LIMIT);
  });

  it("only shows the user's own media", async () => {
    await addMedia(alice.root, ["pending", "error"]);
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    await ensureRootFolder(t.db, bob.user.id);
    expect(await summary(bob.cookie)).toEqual({
      pendingCount: 0,
      processingCount: 0,
      errorCount: 0,
      active: [],
      errors: [],
    });
  });
});

describe("POST /media/:id/retry", () => {
  it("puts a failed media back in its queue and tells the user's streams", async () => {
    const failed = await addOne(alice.root, "error", { type: "video" });
    const events: ServerEvent[] = [];
    t.hub.subscribe(alice.id, (event) => events.push(event));

    const response = await request(mediaRetryPath(failed.id), { method: "POST" });
    expect(response.status).toBe(200);
    expect(mediaSchema.parse(await response.json())).toMatchObject({
      id: failed.id,
      status: "pending",
      error: null,
    });
    expect(t.jobs).toEqual([{ mediaId: failed.id, queue: "video" }]);
    expect(events).toEqual([
      {
        type: "media.status",
        mediaId: failed.id,
        folderId: alice.root.id,
        status: "pending",
        error: null,
      },
    ]);
    const [row] = await t.db.select().from(media).where(eq(media.id, failed.id));
    expect(row).toMatchObject({ status: "pending", error: null });
  });

  it("refuses a media that is not in error (409)", async () => {
    for (const item of await addMedia(alice.root, ["ready", "pending"])) {
      const response = await request(mediaRetryPath(item.id), { method: "POST" });
      expect(response.status).toBe(409);
    }
    expect(t.jobs).toEqual([]);
  });

  it("keeps the media pending for the sweep when Redis is down", async () => {
    const failed = await addOne(alice.root, "error");
    t.failNextEnqueue();
    const response = await request(mediaRetryPath(failed.id), { method: "POST" });
    expect(response.status).toBe(200);
    const [row] = await t.db.select().from(media).where(eq(media.id, failed.id));
    expect(row?.status).toBe("pending");
  });

  it("answers 404 for another user's media, an unknown or a malformed id", async () => {
    const failed = await addOne(alice.root, "error");
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    expect((await request(mediaRetryPath(failed.id), { method: "POST" }, bob.cookie)).status).toBe(
      404,
    );
    expect((await request(mediaRetryPath(crypto.randomUUID()), { method: "POST" })).status).toBe(
      404,
    );
    expect((await request(mediaRetryPath("nope"), { method: "POST" })).status).toBe(404);
    const [row] = await t.db.select().from(media).where(eq(media.id, failed.id));
    expect(row?.status).toBe("error");
  });

  it("requires a session", async () => {
    const failed = await addOne(alice.root, "error");
    expect((await request(mediaRetryPath(failed.id), { method: "POST" }, null)).status).toBe(401);
  });
});
