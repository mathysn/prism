import type { PGlite } from "@electric-sql/pglite";
import { mediaStatuses, mediaTypes, variantKinds } from "@prism/shared";
import { and, eq, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./client";
import { descendantsPattern } from "./folder-path";
import { FolderNotFoundError, createFolder, ensureRootFolder } from "./folders";
import { folders, media, mediaVariants, uploadSessions, users } from "./schema";
import { DEMO_FOLDERS, DEMO_USER, seedDemo } from "./seed-data";
import { createTestDb } from "./testing/test-db";

/** Postgres SQLSTATE of a failed query, looking through Drizzle's wrapper. */
function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if ("code" in current && typeof current.code === "string") {
      return current.code;
    }
    current = current.cause;
  }
  return undefined;
}

async function expectPgError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error, `expected SQLSTATE ${code}`).toBeInstanceOf(Error);
  expect(pgErrorCode(error)).toBe(code);
}

const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const INVALID_ENUM = "22P02";
const SHA = "a".repeat(64);

let db: Db;
let client: PGlite;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
});

beforeEach(async () => {
  // Users own everything else: the cascade empties every table.
  await db.execute(sql`truncate users cascade`);
  await db.insert(users).values([
    { id: "alice", name: "Alice", email: "alice@example.test" },
    { id: "bob", name: "Bob", email: "bob@example.test" },
  ]);
});

afterAll(async () => {
  await client.close();
});

async function insertMedia(ownerId: string, folderId: string, filename = "img.jpg") {
  const [row] = await db
    .insert(media)
    .values({
      ownerId,
      folderId,
      type: "photo",
      filename,
      sizeBytes: 1234,
      mime: "image/jpeg",
      sha256: SHA,
    })
    .returning();
  if (!row) throw new Error("no row");
  return row;
}

describe("enums", () => {
  it("match the shared value sets", async () => {
    const rows = await client.query<{ typname: string; labels: string[] }>(`
      select t.typname, array_agg(e.enumlabel order by e.enumsortorder) as labels
      from pg_type t join pg_enum e on e.enumtypid = t.oid
      group by t.typname`);
    const enums = Object.fromEntries(rows.rows.map((r) => [r.typname, r.labels]));
    expect(enums.media_type).toEqual([...mediaTypes]);
    expect(enums.media_status).toEqual([...mediaStatuses]);
    expect(enums.variant_kind).toEqual([...variantKinds]);
  });

  it("reject unknown values", async () => {
    const root = await ensureRootFolder(db, "alice");
    await expectPgError(
      db.execute(sql`insert into media (owner_id, folder_id, type, filename, size_bytes, mime, sha256)
        values ('alice', ${root.id}, 'audio', 'a.mp3', 1, 'audio/mpeg', ${SHA})`),
      INVALID_ENUM,
    );
  });
});

describe("folders", () => {
  it("creates one implicit root per user, idempotently", async () => {
    const first = await ensureRootFolder(db, "alice");
    const again = await ensureRootFolder(db, "alice");
    expect(again.id).toBe(first.id);
    expect(first.parentId).toBeNull();
    expect(first.path).toBe(`/${first.id}/`);
    await expectPgError(
      db.insert(folders).values({ ownerId: "alice", parentId: null, name: "Autre", path: "/x/" }),
      UNIQUE_VIOLATION,
    );
    const bobRoot = await ensureRootFolder(db, "bob");
    expect(bobRoot.id).not.toBe(first.id);
  });

  it("materializes the path from the parent in createFolder", async () => {
    const root = await ensureRootFolder(db, "alice");
    const trips = await createFolder(db, { ownerId: "alice", parentId: root.id, name: "Voyages" });
    const japan = await createFolder(db, { ownerId: "alice", parentId: trips.id, name: "Japon" });
    expect(trips.path).toBe(`/${root.id}/${trips.id}/`);
    expect(japan.path).toBe(`${trips.path}${japan.id}/`);
  });

  it("refuses a parent owned by someone else", async () => {
    const root = await ensureRootFolder(db, "alice");
    await expect(
      createFolder(db, { ownerId: "bob", parentId: root.id, name: "Intrus" }),
    ).rejects.toBeInstanceOf(FolderNotFoundError);
  });

  it("enforces unique (parent_id, name)", async () => {
    const root = await ensureRootFolder(db, "alice");
    const trips = await createFolder(db, { ownerId: "alice", parentId: root.id, name: "Voyages" });
    await expectPgError(
      createFolder(db, { ownerId: "alice", parentId: root.id, name: "Voyages" }),
      UNIQUE_VIOLATION,
    );
    // Same name under another parent is fine.
    await createFolder(db, { ownerId: "alice", parentId: trips.id, name: "Voyages" });
  });

  it("rejects blank names and names with a slash", async () => {
    const root = await ensureRootFolder(db, "alice");
    await expectPgError(
      createFolder(db, { ownerId: "alice", parentId: root.id, name: "  " }),
      CHECK_VIOLATION,
    );
    await expectPgError(
      createFolder(db, { ownerId: "alice", parentId: root.id, name: "a/b" }),
      CHECK_VIOLATION,
    );
  });

  it("selects a subtree through the path index pattern", async () => {
    const root = await ensureRootFolder(db, "alice");
    const a = await createFolder(db, { ownerId: "alice", parentId: root.id, name: "A" });
    const a1 = await createFolder(db, { ownerId: "alice", parentId: a.id, name: "A1" });
    const a11 = await createFolder(db, { ownerId: "alice", parentId: a1.id, name: "A11" });
    await createFolder(db, { ownerId: "alice", parentId: root.id, name: "B" });
    const subtree = await db
      .select({ id: folders.id })
      .from(folders)
      .where(like(folders.path, descendantsPattern(a.path)));
    expect(subtree.map((f) => f.id).sort()).toEqual([a1.id, a11.id].sort());
  });

  it("uses the path index for subtree lookups", async () => {
    await client.exec("set enable_seqscan = off");
    const plan = await client.query<{ "QUERY PLAN": string }>(
      "explain select id from folders where path like $1",
      ["/r/a/_%"],
    );
    await client.exec("reset enable_seqscan");
    expect(plan.rows.map((r) => r["QUERY PLAN"]).join("\n")).toContain("folders_path_idx");
  });

  it("deletes a subtree with its media and variants", async () => {
    const root = await ensureRootFolder(db, "alice");
    const a = await createFolder(db, { ownerId: "alice", parentId: root.id, name: "A" });
    const a1 = await createFolder(db, { ownerId: "alice", parentId: a.id, name: "A1" });
    const photo = await insertMedia("alice", a1.id);
    await db
      .insert(mediaVariants)
      .values({ mediaId: photo.id, kind: "thumb", s3Key: "k", mime: "image/webp" });

    await db.delete(folders).where(eq(folders.id, a.id));

    expect(await db.select().from(folders)).toHaveLength(1);
    expect(await db.select().from(media)).toHaveLength(0);
    expect(await db.select().from(mediaVariants)).toHaveLength(0);
  });
});

describe("media and variants", () => {
  it("applies defaults: pending status and taken_at", async () => {
    const root = await ensureRootFolder(db, "alice");
    const photo = await insertMedia("alice", root.id);
    expect(photo.status).toBe("pending");
    expect(photo.takenAt).toBeInstanceOf(Date);
  });

  it("requires an existing folder and a hex sha256", async () => {
    await expectPgError(
      db.insert(media).values({
        ownerId: "alice",
        folderId: crypto.randomUUID(),
        type: "photo",
        filename: "x.jpg",
        sizeBytes: 1,
        mime: "image/jpeg",
        sha256: SHA,
      }),
      FK_VIOLATION,
    );
    const root = await ensureRootFolder(db, "alice");
    await expectPgError(
      db.insert(media).values({
        ownerId: "alice",
        folderId: root.id,
        type: "photo",
        filename: "x.jpg",
        sizeBytes: 1,
        mime: "image/jpeg",
        sha256: "not-a-hash",
      }),
      CHECK_VIOLATION,
    );
  });

  it("keys variants on (media_id, kind)", async () => {
    const root = await ensureRootFolder(db, "alice");
    const photo = await insertMedia("alice", root.id);
    const thumb = { mediaId: photo.id, kind: "thumb" as const, s3Key: "a", mime: "image/webp" };
    await db.insert(mediaVariants).values(thumb);
    await db
      .insert(mediaVariants)
      .values({ ...thumb, kind: "preview", s3Key: "b", mime: "image/avif" });
    await expectPgError(db.insert(mediaVariants).values(thumb), UNIQUE_VIOLATION);
  });

  it("serves a folder grid from the (folder_id, taken_at) index", async () => {
    // Disable seq scans so the planner shows the index even on an empty table.
    await client.exec("set enable_seqscan = off");
    const plan = await client.query<{ "QUERY PLAN": string }>(`
      explain select * from media
      where folder_id = '00000000-0000-0000-0000-000000000000'
      order by taken_at desc, id desc limit 50`);
    await client.exec("reset enable_seqscan");
    expect(plan.rows.map((r) => r["QUERY PLAN"]).join("\n")).toContain(
      "media_folder_id_taken_at_idx",
    );
  });
});

describe("upload sessions", () => {
  it("attach a tus upload to its folder and follow the owner", async () => {
    const root = await ensureRootFolder(db, "alice");
    await db.insert(uploadSessions).values({
      tusId: "tus-1",
      ownerId: "alice",
      folderId: root.id,
      relativePath: "Vacances/IMG_1.jpg",
    });
    const [row] = await db.select().from(uploadSessions);
    expect(row?.status).toBe("uploading");

    await db.delete(users).where(eq(users.id, "alice"));
    expect(await db.select().from(uploadSessions)).toHaveLength(0);
    expect(await db.select().from(folders)).toHaveLength(0);
  });
});

describe("seed", () => {
  it("creates the demo tree and is idempotent", async () => {
    const expected = 1 + Object.values(DEMO_FOLDERS).reduce((n, c) => n + 1 + c.length, 0);
    expect((await seedDemo(db)).folderCount).toBe(expected);
    await seedDemo(db);
    const rows = await db.select().from(folders).where(eq(folders.ownerId, DEMO_USER.id));
    expect(rows).toHaveLength(expected);
    const [vacances] = rows.filter((f) => f.name === "Vacances");
    const children = await db
      .select({ name: folders.name })
      .from(folders)
      .where(and(eq(folders.parentId, vacances?.id ?? ""), eq(folders.ownerId, DEMO_USER.id)));
    expect(children.map((c) => c.name).sort()).toEqual(["Bretagne 2024", "Japon 2025"]);
  });
});
