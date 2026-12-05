import { type Folder, media } from "@prism/db";
import { mediaPageSchema } from "@prism/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { ensureRootFolder } from "../db/folders";
import { encodeMediaCursor } from "../db/media";
import { createTestApp } from "../testing/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { id: string; cookie: string; root: Folder };

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { id: user.id, cookie, root: await ensureRootFolder(t.db, user.id) };
});

function get(path: string, cookie: string | null = alice.cookie) {
  return t.app.request(path, { headers: cookie ? { Cookie: cookie } : {} });
}

/** `count` media, one day apart: IMG_0 is the oldest. */
async function addMedia(folder: Folder, count: number) {
  const rows = await t.db
    .insert(media)
    .values(
      Array.from({ length: count }, (_, i) => ({
        ownerId: folder.ownerId,
        folderId: folder.id,
        type: "photo" as const,
        filename: `IMG_${i}.jpg`,
        sizeBytes: 1024,
        mime: "image/jpeg",
        originalKey: "test/original.jpg",
        takenAt: new Date(Date.UTC(2025, 0, 1 + i)),
      })),
    )
    .returning();
  return rows;
}

describe("GET /folders/:id/media", () => {
  it("requires a session", async () => {
    expect((await get(`/folders/${alice.root.id}/media`, null)).status).toBe(401);
  });

  it("lists the folder's media newest first, with their status", async () => {
    await addMedia(alice.root, 3);
    const response = await get(`/folders/${alice.root.id}/media`);
    expect(response.status).toBe(200);
    const page = mediaPageSchema.parse(await response.json());
    expect(page.items.map((item) => item.filename)).toEqual([
      "IMG_2.jpg",
      "IMG_1.jpg",
      "IMG_0.jpg",
    ]);
    expect(page.items[0]).toMatchObject({ status: "pending", type: "photo", sizeBytes: 1024 });
    expect(page.nextCursor).toBeNull();
  });

  it("pages with the cursor it gives, without gaps or repeats", async () => {
    await addMedia(alice.root, 5);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?limit=2&cursor=${cursor}` : "?limit=2";
      const page = mediaPageSchema.parse(
        await (await get(`/folders/${alice.root.id}/media${query}`)).json(),
      );
      seen.push(...page.items.map((item) => item.filename));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(["IMG_4.jpg", "IMG_3.jpg", "IMG_2.jpg", "IMG_1.jpg", "IMG_0.jpg"]);
  });

  it("breaks ties on the date with the id", async () => {
    const rows = await t.db
      .insert(media)
      .values(
        ["a.jpg", "b.jpg", "c.jpg"].map((filename) => ({
          ownerId: alice.id,
          folderId: alice.root.id,
          type: "photo" as const,
          filename,
          sizeBytes: 1,
          mime: "image/jpeg",
          originalKey: "test/original.jpg",
          takenAt: new Date(Date.UTC(2025, 0, 1)),
        })),
      )
      .returning();
    const ids = rows
      .map((row) => row.id)
      .sort()
      .reverse();
    const first = mediaPageSchema.parse(
      await (await get(`/folders/${alice.root.id}/media?limit=1`)).json(),
    );
    const rest = mediaPageSchema.parse(
      await (await get(`/folders/${alice.root.id}/media?cursor=${first.nextCursor ?? ""}`)).json(),
    );
    expect([...first.items, ...rest.items].map((item) => item.id)).toEqual(ids);
  });

  it("answers 404 for another account's folder", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    await addMedia(bobRoot, 1);
    expect((await get(`/folders/${bobRoot.id}/media`)).status).toBe(404);
  });

  it("answers 400 for a cursor or a limit it did not give", async () => {
    expect((await get(`/folders/${alice.root.id}/media?cursor=nope`)).status).toBe(400);
    expect((await get(`/folders/${alice.root.id}/media?limit=0`)).status).toBe(400);
    const valid = encodeMediaCursor({ takenAt: new Date(), id: crypto.randomUUID() });
    expect((await get(`/folders/${alice.root.id}/media?cursor=${valid}`)).status).toBe(200);
  });
});
