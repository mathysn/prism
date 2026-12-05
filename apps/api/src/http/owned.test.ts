import { type Folder, type Media, media } from "@prism/db";
import { apiErrorSchema } from "@prism/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { ensureRootFolder } from "../db/folders";
import { createTestApp } from "../testing/test-app";
import { requireOwnedFolder, requireOwnedMedia } from "./owned";

/**
 * A user can never read another user's folder or media. Every route by id
 * must use these guards, which this test exercises behind the real session
 * middleware; the folder routes add their own cases (folder-routes.test.ts),
 * the media routes (US-16/17) will too.
 */

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { cookie: string; folder: Folder; media: Media };
let bob: { cookie: string };

async function insertMedia(t: TestApp, ownerId: string, folderId: string): Promise<Media> {
  const [row] = await t.db
    .insert(media)
    .values({
      ownerId,
      folderId,
      type: "photo",
      filename: "IMG_0001.jpg",
      sizeBytes: 1024,
      mime: "image/jpeg",
      originalKey: "test/original.jpg",
      sha256: "a".repeat(64),
    })
    .returning();
  if (!row) throw new Error("Media insert returned no row");
  return row;
}

beforeEach(async () => {
  t = await createTestApp();
  t.app.get("/test/folders/:id", async (c) => {
    const folder = await requireOwnedFolder(c.var.db, c.var.user.id, c.req.param("id"));
    return c.json({ id: folder.id });
  });
  t.app.get("/test/media/:id", async (c) => {
    const item = await requireOwnedMedia(c.var.db, c.var.user.id, c.req.param("id"));
    return c.json({ id: item.id });
  });

  const a = await t.createSignedInUser({ email: "alice@exemple.fr" });
  const folder = await ensureRootFolder(t.db, a.user.id);
  alice = { cookie: a.cookie, folder, media: await insertMedia(t, a.user.id, folder.id) };
  bob = { cookie: (await t.createSignedInUser({ email: "bob@exemple.fr" })).cookie };
});

function get(path: string, cookie?: string) {
  return t.app.request(path, { headers: cookie ? { Cookie: cookie } : {} });
}

describe("ownership", () => {
  it("lets the owner read their folder and media", async () => {
    expect((await get(`/test/folders/${alice.folder.id}`, alice.cookie)).status).toBe(200);
    expect((await get(`/test/media/${alice.media.id}`, alice.cookie)).status).toBe(200);
  });

  it("answers 404 when another user reads them, as for a missing id", async () => {
    for (const path of [`/test/folders/${alice.folder.id}`, `/test/media/${alice.media.id}`]) {
      const response = await get(path, bob.cookie);
      expect(response.status).toBe(404);
      expect(apiErrorSchema.parse(await response.json()).error).toBe("not_found");
    }
    const missing = await get(`/test/folders/${crypto.randomUUID()}`, bob.cookie);
    expect(missing.status).toBe(404);
  });

  it("answers 404 on a malformed id instead of a database error", async () => {
    expect((await get("/test/media/not-a-uuid", alice.cookie)).status).toBe(404);
  });

  it("answers 401 before any lookup without a session", async () => {
    expect((await get(`/test/folders/${alice.folder.id}`)).status).toBe(401);
  });
});
