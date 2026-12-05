import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { type Folder, folders, media, uploadSessions } from "@prism/db";
import { MAX_UPLOAD_BYTES, apiErrorSchema, uploadRejectionMessages } from "@prism/shared";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createFolder, ensureFolderPath, ensureRootFolder } from "../db/folders";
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
  relativePath?: string;
  cookie?: string | null;
}

async function create({
  folderId = alice.root.id,
  filename = "IMG_0001.jpg",
  filetype = "image/jpeg",
  size = 11,
  lastModified,
  relativePath,
  cookie = alice.cookie,
}: CreateInput = {}) {
  const metadata: Record<string, string> = { folderId, filename, filetype };
  if (lastModified !== undefined) metadata.lastModified = String(lastModified);
  if (relativePath !== undefined) metadata.relativePath = relativePath;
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
      originalKey: key,
      status: "pending",
      sha256: null,
    });
    expect(row?.takenAt.getTime()).toBe(lastModified);
    expect(t.jobs).toEqual([{ mediaId: row?.id, queue: "media" }]);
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
    // Videos go to their own queue, run one at a time by the worker.
    expect(t.jobs).toEqual([{ mediaId: row?.id, queue: "video" }]);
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

/** A PATCH body whose connection is cut after `at` bytes. */
function cutBody(bytes: Uint8Array, at: number): ReadableStream<Uint8Array> {
  let sent = false;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent) {
        controller.error(new Error("socket hang up"));
        return;
      }
      sent = true;
      controller.enqueue(bytes.slice(0, at));
    },
  });
}

async function sessionOf(key: string) {
  const [session] = await t.db.select().from(uploadSessions).where(eq(uploadSessions.tusId, key));
  return session;
}

describe("resuming an interrupted upload (US-12)", () => {
  it("keeps the bytes that arrived before a cut, and resumes from there", async () => {
    const content = new TextEncoder().encode("0123456789abcdefghij");
    const path = uploadPath(await create({ size: content.byteLength }));
    const cut = new Request(new URL(path, "http://localhost"), {
      method: "PATCH",
      headers: {
        ...TUS,
        "Content-Type": "application/offset+octet-stream",
        "Upload-Offset": "0",
        Cookie: alice.cookie,
      },
      body: cutBody(content, 7),
      duplex: "half",
    });
    await t.app.request(cut);

    const head = await request(path, "HEAD");
    expect(head.headers.get("Upload-Offset")).toBe("7");
    expect(await t.db.select().from(media)).toHaveLength(0);

    // Only the missing bytes are sent again.
    const rest = await send(path, content.slice(7), 7);
    expect(rest.status).toBe(204);
    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    expect(await readFile(join(t.uploadDir, key), "utf8")).toBe("0123456789abcdefghij");
    expect(await t.db.select().from(media)).toHaveLength(1);
  });

  it("refuses a resume at the wrong offset (409), so no byte is written twice", async () => {
    const path = uploadPath(await create({ size: 10 }));
    await send(path, new TextEncoder().encode("01234"));
    const again = await send(path, new TextEncoder().encode("0123456789"), 0);
    expect(again.status).toBe(409);
  });

  it("creates the media on resume when the answer to the last bytes was lost", async () => {
    const content = new TextEncoder().encode("hello world");
    const path = uploadPath(await create({ size: content.byteLength }));
    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    // Every byte reaches the store, but the end of the upload never runs.
    await t.datastore.write(Readable.from([Buffer.from(content)]), key, 0);
    expect(await t.db.select().from(media)).toHaveLength(0);

    const head = await request(path, "HEAD");
    expect(head.status).toBe(200);
    expect(head.headers.get("Upload-Offset")).toBe(String(content.byteLength));
    const rows = await t.db.select().from(media);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(key.split("/")[1]);
    expect(t.jobs).toEqual([{ mediaId: rows[0]?.id, queue: "media" }]);
    expect((await sessionOf(key))?.status).toBe("completed");

    // A second resume changes nothing.
    await request(path, "HEAD");
    expect(await t.db.select().from(media)).toHaveLength(1);
  });

  it("marks the session active on every request, so that it is not purged", async () => {
    const path = uploadPath(await create({ size: 10 }));
    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    const old = new Date(Date.now() - 6 * 24 * 3600 * 1000);
    await t.db.update(uploadSessions).set({ updatedAt: old }).where(eq(uploadSessions.tusId, key));

    await request(path, "HEAD");
    const touched = (await sessionOf(key))?.updatedAt.getTime() ?? 0;
    expect(touched).toBeGreaterThan(Date.now() - 60_000);
  });

  it("does not let another account touch a session", async () => {
    const path = uploadPath(await create({ size: 10 }));
    const key = decodeUploadId(path.split("/").at(-1) ?? "") ?? "";
    const old = new Date(Date.now() - 6 * 24 * 3600 * 1000);
    await t.db.update(uploadSessions).set({ updatedAt: old }).where(eq(uploadSessions.tusId, key));
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    expect((await request(path, "HEAD", bob.cookie)).status).toBe(404);
    expect((await sessionOf(key))?.updatedAt.getTime()).toBe(old.getTime());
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

/** The tree below `parent` as sorted lines: `Japon/`, `Japon/Kyoto/IMG.jpg`… */
async function treeOf(parent: Folder): Promise<string[]> {
  const lines: string[] = [];
  async function walk(folder: Folder, prefix: string) {
    const files = await t.db.select().from(media).where(eq(media.folderId, folder.id));
    for (const file of files) lines.push(`${prefix}${file.filename}`);
    const subFolders = await t.db.select().from(folders).where(eq(folders.parentId, folder.id));
    for (const sub of subFolders) {
      lines.push(`${prefix}${sub.name}/`);
      await walk(sub, `${prefix}${sub.name}/`);
    }
  }
  await walk(parent, "");
  return lines.sort();
}

async function sessionFolderOf(response: Response): Promise<string | undefined> {
  const id = decodeUploadId(uploadPath(response).split("/").at(-1) ?? "");
  const [session] = await t.db
    .select()
    .from(uploadSessions)
    .where(eq(uploadSessions.tusId, id ?? ""));
  return session?.folderId;
}

describe("a file of a whole folder (relativePath)", () => {
  it("creates its sub-folders when its upload is created, and lands in the deepest", async () => {
    const created = await create({ filename: "a.jpg", relativePath: "Japon/Kyoto/a.jpg" });
    expect(created.status).toBe(201);
    expect(await treeOf(alice.root)).toEqual(["Japon/", "Japon/Kyoto/"]);
    const [kyoto] = await t.db.select().from(folders).where(eq(folders.name, "Kyoto"));
    expect(await sessionFolderOf(created)).toBe(kyoto?.id);
    const [session] = await t.db
      .select()
      .from(uploadSessions)
      .where(eq(uploadSessions.folderId, kyoto?.id ?? ""));
    expect(session?.relativePath).toBe("Japon/Kyoto/a.jpg");
    // Materialized path made of ids, like a folder created by hand.
    const [japon] = await t.db.select().from(folders).where(eq(folders.name, "Japon"));
    expect(kyoto?.path).toBe(`/${alice.root.id}/${japon?.id ?? ""}/${kyoto?.id ?? ""}/`);

    const { row } = await upload({ filename: "b.jpg", relativePath: "Japon/Kyoto/b.jpg" });
    expect(row?.folderId).toBe(kyoto?.id);
    expect(await treeOf(alice.root)).toEqual(["Japon/", "Japon/Kyoto/", "Japon/Kyoto/b.jpg"]);
  });

  it("never creates the same sub-folder twice, even for files sent in parallel", async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        create({
          filename: `IMG_${String(i)}.jpg`,
          relativePath: `Japon/Kyoto/IMG_${String(i)}.jpg`,
        }),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual(Array(8).fill(201));
    expect(await treeOf(alice.root)).toEqual(["Japon/", "Japon/Kyoto/"]);
    const targets = new Set(await Promise.all(responses.map(sessionFolderOf)));
    expect(targets.size).toBe(1);
  });

  it("reuses a folder that already has the name, and its files get suffixes", async () => {
    const japon = await mkdir(alice.root, "Japon");
    await upload({ folderId: japon.id, filename: "a.jpg" });
    const { row } = await upload({ filename: "a.jpg", relativePath: "Japon/a.jpg" });
    expect(row?.folderId).toBe(japon.id);
    expect(await treeOf(alice.root)).toEqual(["Japon/", "Japon/a (1).jpg", "Japon/a.jpg"]);
  });

  it("recreates a tree of 3 levels below the target folder", async () => {
    const target = await mkdir(alice.root, "Import");
    const paths = [
      "Voyage/a.jpg",
      "Voyage/Japon/b.jpg",
      "Voyage/Japon/Kyoto/c.mov",
      "Voyage/Japon/Kyoto/d.jpg",
      "Voyage/Italie/e.png",
    ];
    for (const path of paths) {
      await upload({
        folderId: target.id,
        filename: path.split("/").at(-1) ?? "",
        filetype: "",
        relativePath: path,
      });
    }
    expect(await treeOf(target)).toEqual(
      ["Voyage/", "Voyage/Italie/", "Voyage/Japon/", "Voyage/Japon/Kyoto/", ...paths].sort(),
    );
  });

  it("refuses hidden or system entries and bad folder names, and creates nothing", async () => {
    for (const [filename, relativePath] of [
      ["a.jpg", "Japon/.cache/a.jpg"],
      ["._a.jpg", "Japon/._a.jpg"],
      ["a.jpg", "Japon/__MACOSX/a.jpg"],
      ["a.jpg", `Japon/${"x".repeat(256)}/a.jpg`],
    ] as const) {
      const response = await create({ filename, relativePath });
      expect(response.status).toBe(400);
    }
    const refused = await create({ filename: "a.jpg", relativePath: "Japon/.git/a.jpg" });
    expect((await errorOf(refused)).message).toBe(
      "Les fichiers cachés et système ne sont pas importés.",
    );
    expect(await treeOf(alice.root)).toEqual([]);
  });

  it("creates nothing in another account's folder", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    const response = await create({
      folderId: bobRoot.id,
      filename: "a.jpg",
      relativePath: "Japon/a.jpg",
    });
    expect(response.status).toBe(404);
    expect(await treeOf(bobRoot)).toEqual([]);
  });
});

describe("ensureFolderPath", () => {
  it("is idempotent and returns the parent for an empty path", async () => {
    const first = await ensureFolderPath(t.db, {
      ownerId: alice.id,
      parentId: alice.root.id,
      names: ["A", "B", "C"],
    });
    const again = await ensureFolderPath(t.db, {
      ownerId: alice.id,
      parentId: alice.root.id,
      names: ["A", "B", "C"],
    });
    expect(again.id).toBe(first.id);
    const same = await ensureFolderPath(t.db, {
      ownerId: alice.id,
      parentId: first.id,
      names: [],
    });
    expect(same.id).toBe(first.id);
    const count = await t.db
      .select()
      .from(folders)
      .where(and(eq(folders.ownerId, alice.id), eq(folders.name, "B")));
    expect(count).toHaveLength(1);
  });

  it("refuses a parent of another account", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    await expect(
      ensureFolderPath(t.db, { ownerId: bob.user.id, parentId: alice.root.id, names: ["A"] }),
    ).rejects.toThrow("not found");
  });
});
