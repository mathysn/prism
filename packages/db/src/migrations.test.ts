import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";
import { migrationsFolder } from "./migrations";
import * as schema from "./schema";

interface Journal {
  entries: { tag: string }[];
}

/** The migrations folder as it was up to `tag` included. */
async function migrationsUpTo(tag: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "prism-migrations-"));
  await cp(migrationsFolder, dir, { recursive: true });
  const journalPath = join(dir, "meta", "_journal.json");
  const journal = JSON.parse(await readFile(journalPath, "utf8")) as Journal;
  const end = journal.entries.findIndex((entry) => entry.tag === tag);
  await writeFile(
    journalPath,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, end + 1) }),
  );
  return dir;
}

describe("media.original_key migrations", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("fills the key of the media uploaded before it, from the upload session or the file name", async () => {
    const client = new PGlite();
    const db = drizzle({ client, schema });
    const before = await migrationsUpTo("0002_upload");
    dirs.push(before);
    await migrate(db, { migrationsFolder: before });

    await client.exec(`
      INSERT INTO users (id, name, email) VALUES ('u1', 'Alice', 'alice@example.com');
      INSERT INTO folders (id, owner_id, name, path)
        VALUES ('00000000-0000-4000-8000-000000000001', 'u1', 'Dossiers', '/00000000-0000-4000-8000-000000000001/');
      INSERT INTO media (id, owner_id, folder_id, type, filename, size_bytes, mime) VALUES
        ('00000000-0000-4000-8000-0000000000a1', 'u1', '00000000-0000-4000-8000-000000000001', 'photo', 'IMG (1).jpg', 1, 'image/jpeg'),
        ('00000000-0000-4000-8000-0000000000a2', 'u1', '00000000-0000-4000-8000-000000000001', 'photo', 'old.jpg', 1, 'image/jpeg');
      INSERT INTO upload_sessions (tus_id, owner_id, folder_id, status) VALUES
        ('u1/00000000-0000-4000-8000-0000000000a1/IMG.jpg', 'u1', '00000000-0000-4000-8000-000000000001', 'completed');
    `);

    await migrate(db, { migrationsFolder });

    const { rows } = await client.query<{ id: string; original_key: string }>(
      "SELECT id, original_key FROM media ORDER BY id",
    );
    expect(rows).toEqual([
      // From the upload session: the name before the « (1) » suffix.
      {
        id: "00000000-0000-4000-8000-0000000000a1",
        original_key: "u1/00000000-0000-4000-8000-0000000000a1/IMG.jpg",
      },
      // Session purged: rebuilt from the file name.
      {
        id: "00000000-0000-4000-8000-0000000000a2",
        original_key: "u1/00000000-0000-4000-8000-0000000000a2/old.jpg",
      },
    ]);
    await client.close();
  });
});
