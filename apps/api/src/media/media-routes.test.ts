import { type Folder, media, mediaVariants } from "@prism/db";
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
    const valid = encodeMediaCursor({ sort: "date", takenAt: new Date(), id: crypto.randomUUID() });
    expect((await get(`/folders/${alice.root.id}/media?cursor=${valid}`)).status).toBe(200);
  });

  it("answers 400 for an unknown sort or a cursor of the other order", async () => {
    expect((await get(`/folders/${alice.root.id}/media?sort=size`)).status).toBe(400);
    const byDate = encodeMediaCursor({
      sort: "date",
      takenAt: new Date(),
      id: crypto.randomUUID(),
    });
    expect((await get(`/folders/${alice.root.id}/media?sort=name&cursor=${byDate}`)).status).toBe(
      400,
    );
    const byName = encodeMediaCursor({ sort: "name", nameKey: "a", id: crypto.randomUUID() });
    expect((await get(`/folders/${alice.root.id}/media?cursor=${byName}`)).status).toBe(400);
  });
});

describe("GET /folders/:id/media?sort=name", () => {
  async function addNamed(filenames: string[]) {
    await t.db.insert(media).values(
      filenames.map((filename, i) => ({
        ownerId: alice.id,
        folderId: alice.root.id,
        type: "photo" as const,
        filename,
        sizeBytes: 1,
        mime: "image/jpeg",
        originalKey: `test/${i}`,
        takenAt: new Date(Date.UTC(2025, 0, 1 + i)),
      })),
    );
  }

  async function allPages(query: string) {
    const names: string[] = [];
    let cursor: string | null = null;
    do {
      const path = `/folders/${alice.root.id}/media?${query}${cursor ? `&cursor=${cursor}` : ""}`;
      const response = await get(path);
      expect(response.status).toBe(200);
      const page = mediaPageSchema.parse(await response.json());
      names.push(...page.items.map((item) => item.filename));
      cursor = page.nextCursor;
    } while (cursor);
    return names;
  }

  it("sorts A to Z in natural order, ignoring case and accents", async () => {
    await addNamed(["IMG_10.jpg", "zèbre.png", "IMG_2.jpg", "Été.jpg", "img_3.JPG", "Automne.jpg"]);
    expect(await allPages("sort=name")).toEqual([
      "Automne.jpg",
      "Été.jpg",
      "IMG_2.jpg",
      "img_3.JPG",
      "IMG_10.jpg",
      "zèbre.png",
    ]);
  });

  it("pages by name without gaps or repeats, ties broken by id", async () => {
    await addNamed(["b 1.jpg", "b 01.jpg", "a.jpg", "b 001.jpg", "c.jpg"]);
    const names = await allPages("sort=name&limit=2");
    expect(names).toHaveLength(5);
    expect(names[0]).toBe("a.jpg");
    expect(new Set(names.slice(1, 4))).toEqual(new Set(["b 1.jpg", "b 01.jpg", "b 001.jpg"]));
    expect(names[4]).toBe("c.jpg");
  });
});

describe("thumbnail URLs", () => {
  it("signs the thumbnail of each media for 15 minutes, null until it exists", async () => {
    const [withThumb, without] = await addMedia(alice.root, 2);
    if (!withThumb || !without) throw new Error("media not created");
    await t.db.insert(mediaVariants).values({
      mediaId: withThumb.id,
      kind: "thumb",
      s3Key: `${withThumb.id}/thumb`,
      mime: "image/webp",
      width: 400,
      height: 300,
      sizeBytes: 12_000,
    });
    await t.db.insert(mediaVariants).values({
      mediaId: without.id,
      kind: "poster",
      s3Key: `${without.id}/poster`,
      mime: "image/webp",
      width: 2048,
      height: 1536,
      sizeBytes: 120_000,
    });
    const page = mediaPageSchema.parse(await (await get(`/folders/${alice.root.id}/media`)).json());
    const byId = new Map(page.items.map((item) => [item.id, item]));
    expect(byId.get(without.id)?.thumbUrl).toBeNull();
    const url = new URL(byId.get(withThumb.id)?.thumbUrl ?? "");
    // The browser's address of S3, never the API's.
    expect(url.origin).toBe("http://s3.localhost:9000");
    expect(url.pathname).toBe(`/derived/${withThumb.id}/thumb`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("response-cache-control")).toContain("private");

    // Same URL on the next page load: the browser's cache keeps the image.
    const again = mediaPageSchema.parse(
      await (await get(`/folders/${alice.root.id}/media`)).json(),
    );
    expect(again.items.find((item) => item.id === withThumb.id)?.thumbUrl).toBe(url.href);
  });

  it("gives a video its duration with its thumbnail", async () => {
    const [video] = await t.db
      .insert(media)
      .values({
        ownerId: alice.id,
        folderId: alice.root.id,
        type: "video",
        filename: "clip.mp4",
        sizeBytes: 1,
        mime: "video/mp4",
        originalKey: "test/clip.mp4",
        durationS: 42.5,
        status: "processing",
      })
      .returning();
    if (!video) throw new Error("media not created");
    await t.db.insert(mediaVariants).values({
      mediaId: video.id,
      kind: "thumb",
      s3Key: `${video.id}/thumb`,
      mime: "image/webp",
      width: 400,
      height: 225,
      sizeBytes: 9_000,
    });
    const page = mediaPageSchema.parse(await (await get(`/folders/${alice.root.id}/media`)).json());
    expect(page.items[0]).toMatchObject({
      type: "video",
      durationS: 42.5,
      status: "processing",
    });
    expect(page.items[0]?.thumbUrl).toContain(`/derived/${video.id}/thumb?`);
  });
});
