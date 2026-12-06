import { type Folder, media, mediaVariants } from "@prism/db";
import { type MediaDetail, mediaDetailSchema, mediaPageSchema } from "@prism/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createFolder, ensureRootFolder } from "../db/folders";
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

async function detail(id: string, query = ""): Promise<MediaDetail> {
  const response = await get(`/media/${id}${query}`);
  expect(response.status).toBe(200);
  return mediaDetailSchema.parse(await response.json());
}

/** `names.length` media, one day apart: the first is the oldest. */
async function addMedia(folder: Folder, names: string[]) {
  return t.db
    .insert(media)
    .values(
      names.map((filename, i) => ({
        ownerId: folder.ownerId,
        folderId: folder.id,
        type: "photo" as const,
        filename,
        sizeBytes: 1024,
        mime: "image/jpeg",
        originalKey: `test/${filename}`,
        takenAt: new Date(Date.UTC(2025, 0, 1 + i)),
      })),
    )
    .returning();
}

const names = (items: { filename: string }[]) => items.map((item) => item.filename);

describe("GET /media/:id", () => {
  it("requires a session", async () => {
    const [photo] = await addMedia(alice.root, ["a.jpg"]);
    expect((await get(`/media/${photo?.id ?? ""}`, null)).status).toBe(401);
  });

  it("answers 404 for another account's media, an unknown or malformed id", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const [photo] = await addMedia(alice.root, ["a.jpg"]);
    expect((await get(`/media/${photo?.id ?? ""}`, bob.cookie)).status).toBe(404);
    expect((await get("/media/00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await get("/media/pas-un-id")).status).toBe(404);
  });

  it("answers 400 for an unknown order", async () => {
    const [photo] = await addMedia(alice.root, ["a.jpg"]);
    expect((await get(`/media/${photo?.id ?? ""}?sort=size`)).status).toBe(400);
  });

  it("leaves GET /media/processing to the processing panel", async () => {
    const response = await get("/media/processing");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ pendingCount: 0 });
  });

  it("places the media in the grid's order by date, with its neighbors nearest first", async () => {
    // Newest first: IMG_9 … IMG_0.
    const rows = await addMedia(
      alice.root,
      Array.from({ length: 10 }, (_, i) => `IMG_${i}.jpg`),
    );
    const sixth = rows[4];
    if (!sixth) throw new Error("media not created");
    const { siblings, filename } = await detail(sixth.id);
    expect(filename).toBe("IMG_4.jpg");
    expect(siblings).toMatchObject({ sort: "date", index: 5, total: 10 });
    expect(names(siblings.previous)).toEqual(["IMG_5.jpg", "IMG_6.jpg", "IMG_7.jpg", "IMG_8.jpg"]);
    expect(names(siblings.next)).toEqual(["IMG_3.jpg", "IMG_2.jpg", "IMG_1.jpg", "IMG_0.jpg"]);

    // At the ends of the grid.
    const newest = await detail(rows[9]?.id ?? "");
    expect(newest.siblings).toMatchObject({ index: 0, previous: [] });
    expect(names(newest.siblings.next)).toEqual([
      "IMG_8.jpg",
      "IMG_7.jpg",
      "IMG_6.jpg",
      "IMG_5.jpg",
    ]);
    const oldest = await detail(rows[0]?.id ?? "");
    expect(oldest.siblings).toMatchObject({ index: 9, next: [] });
  });

  it("follows the same order as the grid, ties on the date included", async () => {
    const sameDay = new Date(Date.UTC(2025, 5, 1));
    await t.db.insert(media).values(
      ["a.jpg", "b.jpg", "c.jpg", "d.jpg"].map((filename) => ({
        ownerId: alice.id,
        folderId: alice.root.id,
        type: "photo" as const,
        filename,
        sizeBytes: 1,
        mime: "image/jpeg",
        originalKey: `test/${filename}`,
        takenAt: sameDay,
      })),
    );
    for (const sort of ["date", "name"] as const) {
      const grid = mediaPageSchema.parse(
        await (await get(`/folders/${alice.root.id}/media?sort=${sort}`)).json(),
      ).items;
      for (const [index, item] of grid.entries()) {
        const { siblings } = await detail(item.id, `?sort=${sort}`);
        expect(siblings.index).toBe(index);
        expect(siblings.previous.map((other) => other.id)).toEqual(
          grid
            .slice(0, index)
            .reverse()
            .map((other) => other.id),
        );
        expect(siblings.next.map((other) => other.id)).toEqual(
          grid.slice(index + 1).map((other) => other.id),
        );
      }
    }
  });

  it("places the media by name in natural order, within its own folder only", async () => {
    const japon = await createFolder(t.db, {
      ownerId: alice.id,
      parentId: alice.root.id,
      name: "Japon",
    });
    const rows = await addMedia(japon, ["IMG_10.jpg", "img_2.jpg", "IMG_1.jpg", "Été.jpg"]);
    await addMedia(alice.root, ["IMG_3.jpg"]);
    const two = rows[1];
    if (!two) throw new Error("media not created");
    const { siblings } = await detail(two.id, "?sort=name");
    expect(siblings).toMatchObject({ sort: "name", index: 2, total: 4 });
    expect(names(siblings.previous)).toEqual(["IMG_1.jpg", "Été.jpg"]);
    expect(names(siblings.next)).toEqual(["IMG_10.jpg"]);
  });

  it("signs the pictures of the viewer, not the video playlists", async () => {
    const [photo, neighbor] = await addMedia(alice.root, ["photo.heic", "voisine.jpg"]);
    if (!photo || !neighbor) throw new Error("media not created");
    await t.db.update(media).set({
      status: "ready",
      width: 4032,
      height: 3024,
      exif: { Make: "Apple" },
      lat: 34.97,
      lng: 135.77,
    });
    const variant = (
      mediaId: string,
      kind: "thumb" | "preview_avif" | "preview_webp" | "hls_master",
    ) => ({
      mediaId,
      kind,
      s3Key: `${mediaId}/${kind}`,
      mime:
        kind === "preview_avif"
          ? "image/avif"
          : kind === "hls_master"
            ? "application/vnd.apple.mpegurl"
            : "image/webp",
      width: kind === "thumb" ? 533 : 2048,
      height: kind === "thumb" ? 400 : 1536,
      sizeBytes: 1000,
    });
    await t.db
      .insert(mediaVariants)
      .values([
        variant(photo.id, "thumb"),
        variant(photo.id, "preview_avif"),
        variant(photo.id, "preview_webp"),
        variant(photo.id, "hls_master"),
        variant(neighbor.id, "thumb"),
      ]);

    const found = await detail(photo.id);
    expect(found).toMatchObject({
      status: "ready",
      width: 4032,
      height: 3024,
      exif: { Make: "Apple" },
      lat: 34.97,
      lng: 135.77,
    });
    expect(found.variants.map((item) => item.kind).sort()).toEqual([
      "preview_avif",
      "preview_webp",
      "thumb",
    ]);
    const avif = found.variants.find((item) => item.kind === "preview_avif");
    expect(avif).toMatchObject({ mime: "image/avif", width: 2048, height: 1536 });
    const url = new URL(avif?.url ?? "");
    expect(url.origin).toBe("http://s3.localhost:9000");
    expect(url.pathname).toBe(`/derived/${photo.id}/preview_avif`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(found.thumbUrl).toContain(`/derived/${photo.id}/thumb?`);
    // The neighbors come with their thumbnail, shown while their preview loads.
    expect(found.siblings.previous[0]?.thumbUrl).toContain(`/derived/${neighbor.id}/thumb?`);
  });
});
