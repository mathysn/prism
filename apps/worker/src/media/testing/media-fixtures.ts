import { readFile } from "node:fs/promises";
import { type Media, folders, media, users } from "@prism/db";
import { createTestDb } from "@prism/db/testing";
import { createMemoryMediaStorage } from "../../storage/memory-media-storage";
import { type FixtureName, fixture } from "../../photos/testing/fixtures";
import type { MediaJobDeps } from "../process-media";

const OWNER = "user-1";
const FOLDER = "00000000-0000-4000-8000-000000000001";

/** PGlite with one user and folder, memory storage, and helpers to add uploaded media. */
export async function createMediaTestEnv() {
  const { db, client } = await createTestDb();
  await db.insert(users).values({ id: OWNER, name: "Alice", email: "alice@example.com" });
  await db
    .insert(folders)
    .values({ id: FOLDER, ownerId: OWNER, name: "Dossiers", path: `/${FOLDER}/` });
  const { storage, originals, derived } = createMemoryMediaStorage();
  const deps: MediaJobDeps = { db, storage, timeZone: "Europe/Paris" };

  /** A `pending` media as the upload leaves it, with its original in storage. */
  async function addUploaded(
    file: FixtureName | { name: string; bytes: Buffer },
    values: Partial<typeof media.$inferInsert> = {},
  ): Promise<Media> {
    const name = typeof file === "string" ? file : file.name;
    const bytes = typeof file === "string" ? await readFile(fixture(file)) : file.bytes;
    const id = crypto.randomUUID();
    const originalKey = `${OWNER}/${id}/${name}`;
    originals.set(originalKey, bytes);
    const [row] = await db
      .insert(media)
      .values({
        id,
        ownerId: OWNER,
        folderId: FOLDER,
        type: "photo",
        filename: name,
        sizeBytes: bytes.length,
        mime: "image/jpeg",
        originalKey,
        takenAt: new Date("2026-01-10T10:00:00Z"),
        ...values,
      })
      .returning();
    if (!row) throw new Error("media not inserted");
    return row;
  }

  return { db, client, deps, originals, derived, addUploaded };
}
