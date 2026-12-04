import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { MAX_UPLOAD_BYTES, apiErrorSchema, uploadRejectionMessages } from "@prism/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createFolder, ensureRootFolder } from "../db/folders";
import { type Folder, media, uploadSessions } from "../db/schema";
import { createTestApp } from "../testing/test-app";
import { decodeUploadId } from "./upload-key";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { id: string; cookie: string; root: Folder };

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { id: user.id, cookie, root: await ensureRootFolder(t.db, user.id) };
});

const TUS = { "Tus-Resumable": "1.0.0" };

/** tus `Upload-Metadata`: `key base64(value)` pairs. */
function encodeMetadata(metadata: Record<string, string>): string {
  return Object.entries(metadata)
    .map(([key, value]) => `${key} ${Buffer.from(value).toString("base64")}`)
    .join(",");
}

interface CreateInput {
  folderId?: string;
  filename?: string;
  filetype?: string;
  size?: number;
  lastModified?: number;
  cookie?: string | null;
}

async function create({
  folderId = alice.root.id,
  filename = "IMG_0001.jpg",
  filetype = "image/jpeg",
  size = 11,
  lastModified,
  cookie = alice.cookie,
}: CreateInput = {}) {
  const metadata: Record<string, string> = { folderId, filename, filetype };
  if (lastModified !== undefined) metadata.lastModified = String(lastModified);
  return await t.app.request("/uploads", {
    method: "POST",
    headers: {
      ...TUS,
      "Upload-Length": String(size),
      "Upload-Metadata": encodeMetadata(metadata),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
}

/** The upload's URL, resolved like tus-js-client does (relative to the creation URL). */
function uploadPath(response: Response): string {
  const location = response.headers.get("Location");
  if (!location) throw new Error(`No Location (status ${response.status})`);
  return new URL(location, "http://localhost/uploads").pathname;
}

async function send(path: string, bytes: Uint8Array, offset = 0, cookie = alice.cookie) {
  return await t.app.request(path, {
    method: "PATCH",
    headers: {
      ...TUS,
      "Content-Type": "application/offset+octet-stream",
      "Upload-Offset": String(offset),
      Cookie: cookie,
    },
    body: bytes,
  });
}

async function request(path: string, method: string, cookie: string | null = alice.cookie) {
  return await t.app.request(path, {
    method,
    headers: { ...TUS, ...(cookie ? { Cookie: cookie } : {}) },
  });
}

/** Creates and sends a whole file; returns the media created. */
async function upload(input: CreateInput & { content?: string } = {}) {
  const content = new TextEncoder().encode(input.content ?? "hello world");
  const created = await create({ ...input, size: content.byteLength });
  expect(created.status).toBe(201);
  const path = uploadPath(created);
  const done = await send(path, content);
  expect(done.status).toBe(204);
  const key = decodeUploadId(path.split("/").at(-1) ?? "");
  if (!key) throw new Error("Bad upload id");
  const mediaId = key.split("/")[1] ?? "";
  const [row] = await t.db.select().from(media).where(eq(media.id, mediaId));
  return { path, key, mediaId, row };
}

async function errorOf(response: Response) {
  return apiErrorSchema.parse(JSON.parse(await response.text()));
}

function mkdir(parent: Folder, name: string, ownerId = alice.id) {
  return createFolder(t.db, { ownerId, parentId: parent.id, name });
}

describe("POST /uploads (creation)", () => {
  it("requires a session", async () => {
    expect((await create({ cookie: null })).status).toBe(401);
  });

  it("creates an upload under {ownerId}/{mediaId}/{name} and records its folder", async () => {
    const japon = await mkdir(alice.root, "Japon");
    const response = await create({ folderId: japon.id, filename: "Kyoto.HEIC" });
    expect(response.status).toBe(201);
    const location = response.headers.get("Location") ?? "";
    // Relative, so that the web app's /api prefix is kept.
    expect(location).toMatch(/^uploads\/[A-Za-z0-9_-]+$/);

    const key = decodeUploadId(location.split("/")[1] ?? "");
    expect(key).toMatch(new RegExp(`^${alice.id}/[0-9a-f-]{36}/Kyoto\\.HEIC$`));
    const [session] = await t.db.select().from(uploadSessions);
    expect(session).toMatchObject({
      tusId: key,
      ownerId: alice.id,
      folderId: japon.id,
      status: "uploading",
    });
  });

  it("keeps separators and controls out of the key", async () => {
    const response = await create({ filename: "a/b\\c\u0007.jpg" });
    const key = decodeUploadId(uploadPath(response).split("/").at(-1) ?? "");
    expect(key?.split("/")).toHaveLength(3);
    expect(key?.endsWith("/a_b_c_.jpg")).toBe(true);
  });

  it("refuses a format outside the list with 415 and a clear message", async () => {
    const response = await create({ filename: "billets-train.pdf", filetype: "application/pdf" });
    expect(response.status).toBe(415);
    expect(await errorOf(response)).toEqual({
      error: "unsupported_media_type",
      message: uploadRejectionMessages.unsupported_type.long,
    });
    expect(await t.db.select().from(uploadSessions)).toHaveLength(0);
  });

  it("accepts HEIC and MKV sent without a type, from their extension", async () => {
    expect((await create({ filename: "IMG.heic", filetype: "" })).status).toBe(201);
    expect(
      (await create({ filename: "film.MKV", filetype: "application/octet-stream" })).status,
    ).toBe(201);
  });

  it("refuses a file over 10 GB with 413 and a clear message", async () => {
    const response = await create({
      size: MAX_UPLOAD_BYTES + 1,
      filename: "film.mov",
      filetype: "video/quicktime",
    });
    expect(response.status).toBe(413);
    expect(await errorOf(response)).toEqual({
      error: "payload_too_large",
      message: uploadRejectionMessages.too_large.long,
    });
  });

  it("accepts a file of exactly 10 GB", async () => {
    const response = await create({
      size: MAX_UPLOAD_BYTES,
      filename: "film.mp4",
      filetype: "video/mp4",
    });
    expect(response.status).toBe(201);
  });

  it("refuses an empty file", async () => {
    const response = await create({ size: 0 });
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toBe(uploadRejectionMessages.empty.long);
  });

  it("refuses metadata without a target folder or a name", async () => {
    const noFolder = await t.app.request("/uploads", {
      method: "POST",
      headers: {
        ...TUS,
        "Upload-Length": "4",
        "Upload-Metadata": encodeMetadata({ filename: "a.jpg" }),
        Cookie: alice.cookie,
      },
    });
    expect(noFolder.status).toBe(400);
    expect((await create({ filename: "  " })).status).toBe(400);
  });

  it("answers 404 for a folder of another account or an unknown one", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    expect((await create({ folderId: bobRoot.id })).status).toBe(404);
    expect((await create({ folderId: crypto.randomUUID() })).status).toBe(404);
  });
});

describe("PATCH /uploads/:id (end of a file)", () => {
  it("stores the bytes, creates a pending media and queues its job", async () => {
    const japon = await mkdir(alice.root, "Japon");
    const lastModified = Date.UTC(2025, 3, 12, 9, 30);
    const content = new TextEncoder().encode("0123456789");
    const created = await create({ folderId: japon.id, size: 10, lastModified });
    const path = uploadPath(created);

    const first = await send(path, content.slice(0, 4));
    expect(first.status).toBe(204);
    expect(first.headers.get("Upload-Offset")).toBe("4");
    expect(await t.db.select().from(media)).toHaveLength(0);

    // Resume: HEAD tells where to continue.
    const head = await request(path, "HEAD");
    expect(head.status).toBe(200);
    expect(head.headers.get("Upload-Offset")).toBe("4");

    const last = await send(path, content.slice(4), 4);
    expect(last.status).toBe(204);

    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    expect(await readFile(join(t.uploadDir, key), "utf8")).toBe("0123456789");
    const [row] = await t.db.select().from(media);
    expect(row).toMatchObject({
      id: key.split("/")[1],
      ownerId: alice.id,
      folderId: japon.id,
      type: "photo",
      filename: "IMG_0001.jpg",
      sizeBytes: 10,
      mime: "image/jpeg",
      status: "pending",
      sha256: null,
    });
    expect(row?.takenAt.getTime()).toBe(lastModified);
    expect(t.jobs).toEqual([{ mediaId: row?.id }]);
    const [session] = await t.db.select().from(uploadSessions);
    expect(session?.status).toBe("completed");
  });

  it("dates the media of the upload when the file gives no date", async () => {
    const before = Date.now();
    const { row } = await upload();
    expect(row?.takenAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("types videos as videos", async () => {
    const { row } = await upload({ filename: "VID.MOV", filetype: "video/quicktime" });
    expect(row).toMatchObject({ type: "video", mime: "video/quicktime" });
  });

  it("suffixes a name already taken in the folder: (1), (2)", async () => {
    const names: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { row } = await upload({ filename: "IMG_0001.jpg" });
      names.push(row?.filename ?? "");
    }
    expect(names).toEqual(["IMG_0001.jpg", "IMG_0001 (1).jpg", "IMG_0001 (2).jpg"]);
    // Another folder has its own names.
    const autre = await mkdir(alice.root, "Autre");
    expect((await upload({ folderId: autre.id })).row?.filename).toBe("IMG_0001.jpg");
  });

  it("gives distinct names to the same file finishing in parallel", async () => {
    const content = new TextEncoder().encode("abc");
    const paths = await Promise.all(
      Array.from({ length: 4 }, async () =>
        uploadPath(await create({ filename: "x.png", filetype: "image/png", size: 3 })),
      ),
    );
    const results = await Promise.all(paths.map((path) => send(path, content)));
    expect(results.map((r) => r.status)).toEqual([204, 204, 204, 204]);
    const rows = await t.db.select({ filename: media.filename }).from(media);
    expect(rows.map((r) => r.filename).sort()).toEqual([
      "x (1).png",
      "x (2).png",
      "x (3).png",
      "x.png",
    ]);
  });

  it("still creates the media when the queue is down", async () => {
    t.failNextEnqueue();
    const { row } = await upload();
    expect(row?.status).toBe("pending");
    expect(t.jobs).toEqual([]);
  });
});

describe("an upload belongs to its owner", () => {
  it("answers 404 to another account on HEAD, PATCH and DELETE", async () => {
    const path = uploadPath(await create());
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    expect((await request(path, "HEAD", bob.cookie)).status).toBe(404);
    expect((await send(path, new Uint8Array(11), 0, bob.cookie)).status).toBe(404);
    expect((await request(path, "DELETE", bob.cookie)).status).toBe(404);
    expect((await request(path, "HEAD")).status).toBe(200);
  });

  it("requires a session on an existing upload", async () => {
    const path = uploadPath(await create());
    expect((await request(path, "HEAD", null)).status).toBe(401);
  });

  it("answers 404 to an id it did not make", async () => {
    expect((await request("/uploads/bm90LWEta2V5", "HEAD")).status).toBe(404);
    expect((await request("/uploads/%2E%2E", "HEAD")).status).toBe(404);
  });

  it("never serves the bytes back (originals are read from S3)", async () => {
    const { path } = await upload();
    expect((await request(path, "GET")).status).toBe(404);
  });
});

describe("DELETE /uploads/:id (cancel)", () => {
  it("drops the bytes and marks the session failed", async () => {
    const path = uploadPath(await create({ size: 10 }));
    await send(path, new TextEncoder().encode("01234"));
    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    expect((await stat(join(t.uploadDir, key))).size).toBe(5);

    const response = await request(path, "DELETE");
    expect(response.status).toBe(204);
    await expect(stat(join(t.uploadDir, key))).rejects.toThrow();
    await expect
      .poll(async () => (await t.db.select().from(uploadSessions))[0]?.status)
      .toBe("failed");
    expect(await t.db.select().from(media)).toHaveLength(0);
  });
});

describe("a finished upload", () => {
  it("cannot be cancelled any more: its original stays", async () => {
    const { path, key } = await upload();
    const response = await request(path, "DELETE");
    expect(response.status).toBe(400);
    expect(await readFile(join(t.uploadDir, key), "utf8")).toBe("hello world");
  });
});

describe("names with LIKE wildcards", () => {
  it("are suffixed like any other", async () => {
    await upload({ filename: "100%_vrai.jpg" });
    await upload({ filename: "100x_vrai.jpg" });
    expect((await upload({ filename: "100%_vrai.jpg" })).row?.filename).toBe("100%_vrai (1).jpg");
  });
});
