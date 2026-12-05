import { stat } from "node:fs/promises";
import { join } from "node:path";
import { ABANDONED_UPLOAD_AFTER_MS } from "@prism/shared";
import type { DataStore } from "@tus/utils";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ensureRootFolder } from "../db/folders";
import { type Folder, uploadSessions } from "../db/schema";
import { createTestApp } from "../testing/test-app";
import { purgeUploadSessions } from "./purge-upload-sessions";
import { decodeUploadId } from "./upload-key";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { cookie: string; root: Folder };

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { cookie, root: await ensureRootFolder(t.db, user.id) };
});

const TUS = { "Tus-Resumable": "1.0.0" };
const DAY = 24 * 3600 * 1000;

/** Starts an upload of 10 bytes and sends `sent` of them; returns its tus id. */
async function startUpload(sent: number, filename = "IMG_0001.jpg"): Promise<string> {
  const metadata = [
    `folderId ${Buffer.from(alice.root.id).toString("base64")}`,
    `filename ${Buffer.from(filename).toString("base64")}`,
  ].join(",");
  const created = await t.app.request("/uploads", {
    method: "POST",
    headers: { ...TUS, "Upload-Length": "10", "Upload-Metadata": metadata, Cookie: alice.cookie },
  });
  const location = created.headers.get("Location") ?? "";
  const path = new URL(location, "http://localhost/uploads").pathname;
  if (sent > 0) {
    const patched = await t.app.request(path, {
      method: "PATCH",
      headers: {
        ...TUS,
        "Content-Type": "application/offset+octet-stream",
        "Upload-Offset": "0",
        Cookie: alice.cookie,
      },
      body: new Uint8Array(sent),
    });
    expect(patched.status).toBe(204);
  }
  const key = decodeUploadId(path.split("/").at(-1) ?? "");
  if (!key) throw new Error("Bad upload id");
  return key;
}

async function age(tusId: string, ms: number) {
  await t.db
    .update(uploadSessions)
    .set({ updatedAt: new Date(Date.now() - ms) })
    .where(eq(uploadSessions.tusId, tusId));
}

async function sessionIds() {
  const rows = await t.db.select({ tusId: uploadSessions.tusId }).from(uploadSessions);
  return rows.map((row) => row.tusId).sort();
}

const exists = (key: string) =>
  stat(join(t.uploadDir, key)).then(
    () => true,
    () => false,
  );

describe("purgeUploadSessions", () => {
  it("drops the bytes and the session of an upload untouched for 7 days", async () => {
    const abandoned = await startUpload(4);
    await age(abandoned, ABANDONED_UPLOAD_AFTER_MS + 60_000);
    expect(await exists(abandoned)).toBe(true);

    const result = await purgeUploadSessions({ db: t.db, datastore: t.datastore });
    expect(result).toEqual({ abandoned: 1, ended: 0, failed: 0 });
    expect(await exists(abandoned)).toBe(false);
    expect(await sessionIds()).toEqual([]);
  });

  it("keeps an upload touched less than 7 days ago, which can still resume", async () => {
    const recent = await startUpload(4);
    await age(recent, ABANDONED_UPLOAD_AFTER_MS - 60 * 60_000);
    expect(await purgeUploadSessions({ db: t.db, datastore: t.datastore })).toEqual({
      abandoned: 0,
      ended: 0,
      failed: 0,
    });
    expect(await exists(recent)).toBe(true);
    expect(await sessionIds()).toEqual([recent]);
  });

  it("drops the sessions of finished and cancelled uploads after 7 days, never the original", async () => {
    const finished = await startUpload(10, "done.jpg");
    const cancelled = await startUpload(2, "cancelled.jpg");
    await t.app.request(`/uploads/${Buffer.from(cancelled).toString("base64url")}`, {
      method: "DELETE",
      headers: { ...TUS, Cookie: alice.cookie },
    });
    await expect
      .poll(async () => (await t.db.select().from(uploadSessions)).map((row) => row.status).sort())
      .toEqual(["completed", "failed"]);
    const fresh = await startUpload(10, "fresh.jpg");
    await age(finished, 8 * DAY);
    await age(cancelled, 8 * DAY);

    const result = await purgeUploadSessions({ db: t.db, datastore: t.datastore });
    expect(result).toEqual({ abandoned: 0, ended: 2, failed: 0 });
    expect(await sessionIds()).toEqual([fresh]);
    expect(await exists(finished)).toBe(true);
  });

  it("drops a session whose bytes are already gone", async () => {
    const abandoned = await startUpload(0);
    await t.datastore.remove(abandoned);
    await age(abandoned, 8 * DAY);
    expect((await purgeUploadSessions({ db: t.db, datastore: t.datastore })).abandoned).toBe(1);
    expect(await sessionIds()).toEqual([]);
  });

  it("keeps the session for the next run when the store fails", async () => {
    const abandoned = await startUpload(4);
    await age(abandoned, 8 * DAY);
    const broken: DataStore = Object.create(t.datastore) as DataStore;
    broken.remove = () => Promise.reject(new Error("S3 unreachable"));

    const result = await purgeUploadSessions({ db: t.db, datastore: broken });
    expect(result).toEqual({ abandoned: 0, ended: 0, failed: 1 });
    expect(await sessionIds()).toEqual([abandoned]);

    expect((await purgeUploadSessions({ db: t.db, datastore: t.datastore })).abandoned).toBe(1);
    expect(await exists(abandoned)).toBe(false);
  });

  it("purges every abandoned upload in one run", async () => {
    const ids = await Promise.all(
      Array.from({ length: 5 }, (_, i) => startUpload(1, `IMG_${String(i)}.jpg`)),
    );
    for (const id of ids) await age(id, 8 * DAY);
    const result = await purgeUploadSessions({ db: t.db, datastore: t.datastore });
    expect(result.abandoned).toBe(5);
  });
});
