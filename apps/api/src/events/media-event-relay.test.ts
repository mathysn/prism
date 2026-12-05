import { type Folder, media } from "@prism/db";
import { createTestDb } from "@prism/db/testing";
import type { ServerEvent } from "@prism/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createUserAccount } from "../auth/create-user";
import { ensureRootFolder } from "../db/folders";
import { EventHub } from "./event-hub";
import { type MediaEventRelay, createMediaEventRelay } from "./media-event-relay";

type TestDb = Awaited<ReturnType<typeof createTestDb>>["db"];

let db: TestDb;
let hub: EventHub;
let relay: MediaEventRelay;
let root: Folder;
let received: { userId: string; event: ServerEvent }[];

async function addUser(email: string) {
  const user = await createUserAccount(db, { email, password: "correct horse battery" });
  return { user, root: await ensureRootFolder(db, user.id) };
}

async function addMedia(folder: Folder, status: "pending" | "processing" | "error" = "pending") {
  const [row] = await db
    .insert(media)
    .values({
      ownerId: folder.ownerId,
      folderId: folder.id,
      type: "video",
      filename: `VID_${crypto.randomUUID()}.mov`,
      sizeBytes: 1024,
      mime: "video/quicktime",
      originalKey: "test/original.mov",
      status,
      error: status === "error" ? "La conversion a échoué." : null,
    })
    .returning();
  if (!row) throw new Error("Media not inserted");
  return row;
}

beforeEach(async () => {
  ({ db } = await createTestDb());
  hub = new EventHub();
  relay = createMediaEventRelay({ db, hub });
  ({ root } = await addUser("alice@exemple.fr"));
  received = [];
  for (const userId of [root.ownerId]) {
    hub.subscribe(userId, (event) => received.push({ userId, event }));
  }
});

describe("createMediaEventRelay", () => {
  it("relays a job's life as statuses read back from the database", async () => {
    const row = await addMedia(root);
    await relay.handle({ kind: "waiting", mediaId: row.id });
    // The worker marks the row a moment after the job starts: `active` is processing already.
    await relay.handle({ kind: "active", mediaId: row.id });
    await db.update(media).set({ status: "ready" }).where(eq(media.id, row.id));
    await relay.handle({ kind: "completed", mediaId: row.id });

    const base = { type: "media.status", mediaId: row.id, folderId: root.id, error: null };
    expect(received.map(({ event }) => event)).toEqual([
      { ...base, status: "pending" },
      { ...base, status: "processing" },
      { ...base, status: "ready" },
    ]);
  });

  it("sends the error message of a job's last failure", async () => {
    const row = await addMedia(root, "error");
    await relay.handle({ kind: "failed", mediaId: row.id });
    expect(received.map(({ event }) => event)).toEqual([
      {
        type: "media.status",
        mediaId: row.id,
        folderId: root.id,
        status: "error",
        error: "La conversion a échoué.",
      },
    ]);
  });

  it("relays the progress of a job, and drops a malformed one", async () => {
    const row = await addMedia(root, "processing");
    await relay.handle({
      kind: "progress",
      mediaId: row.id,
      data: { percent: 35, current: "hls_720p", playable: false },
    });
    await relay.handle({ kind: "progress", mediaId: row.id, data: 35 });
    expect(received.map(({ event }) => event)).toEqual([
      {
        type: "media.progress",
        mediaId: row.id,
        folderId: root.id,
        percent: 35,
        current: "hls_720p",
        playable: false,
      },
    ]);
  });

  it("only tells the media's owner", async () => {
    const bob = await addUser("bob@exemple.fr");
    hub.subscribe(bob.user.id, (event) => received.push({ userId: bob.user.id, event }));
    const row = await addMedia(bob.root);
    await relay.handle({ kind: "waiting", mediaId: row.id });
    expect(received.map(({ userId }) => userId)).toEqual([bob.user.id]);
  });

  it("keeps the order of a media's events even when they arrive together", async () => {
    const row = await addMedia(root, "processing");
    await Promise.all([
      relay.handle({ kind: "active", mediaId: row.id }),
      relay.handle({
        kind: "progress",
        mediaId: row.id,
        data: { percent: 50, current: null, playable: false },
      }),
      db
        .update(media)
        .set({ status: "ready" })
        .where(eq(media.id, row.id))
        .then(() => relay.handle({ kind: "completed", mediaId: row.id })),
    ]);
    expect(
      received.map(({ event }) => (event.type === "media.status" ? event.status : "progress")),
    ).toEqual(["processing", "progress", "ready"]);
  });

  it("ignores jobs that are not media, deleted media, and works only while someone listens", async () => {
    await relay.handle({ kind: "active", mediaId: "repeat:purge-upload-sessions" });
    await relay.handle({ kind: "completed", mediaId: crypto.randomUUID() });
    const quiet = new EventHub();
    const row = await addMedia(root);
    await createMediaEventRelay({ db, hub: quiet }).handle({ kind: "waiting", mediaId: row.id });
    expect(received).toEqual([]);
  });
});
