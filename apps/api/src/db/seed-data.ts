import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { createFolder, ensureRootFolder } from "./folders";
import { folders, users } from "./schema";

export const DEMO_USER = {
  id: "demo-user",
  name: "Démo",
  email: "demo@prism.local",
} as const;

/** Demo tree: top-level folders and their sub-folders. */
export const DEMO_FOLDERS: Readonly<Record<string, readonly string[]>> = {
  Vacances: ["Bretagne 2024", "Japon 2025"],
  Famille: ["Anniversaires", "Noël"],
  Projets: [],
};

async function ensureChild(db: Db, ownerId: string, parentId: string, name: string) {
  const [existing] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.parentId, parentId), eq(folders.name, name)));
  return existing ?? createFolder(db, { ownerId, parentId, name });
}

/** Inserts the demo user and folders. Idempotent: running it twice changes nothing. */
export async function seedDemo(db: Db): Promise<{ folderCount: number }> {
  await db.insert(users).values(DEMO_USER).onConflictDoNothing();
  const root = await ensureRootFolder(db, DEMO_USER.id);
  let folderCount = 1;
  for (const [name, children] of Object.entries(DEMO_FOLDERS)) {
    const folder = await ensureChild(db, DEMO_USER.id, root.id, name);
    folderCount += 1;
    for (const child of children) {
      await ensureChild(db, DEMO_USER.id, folder.id, child);
      folderCount += 1;
    }
  }
  return { folderCount };
}
