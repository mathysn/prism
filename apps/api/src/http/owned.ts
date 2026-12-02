import { idSchema } from "@prism/shared";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { type Folder, type Media, folders, media } from "../db/schema";
import { ApiError } from "./api-error";

/**
 * Ownership guards: every route that reads or changes a folder or a media
 * by id goes through them. A missing id, a malformed id and another user's
 * id all give the same 404, so ids of other accounts cannot be probed.
 */

export async function requireOwnedFolder(db: Db, ownerId: string, id: string): Promise<Folder> {
  const notFound = ApiError.notFound("Ce dossier est introuvable.");
  if (!idSchema.safeParse(id).success) throw notFound;
  const [folder] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.ownerId, ownerId)));
  if (!folder) throw notFound;
  return folder;
}

export async function requireOwnedMedia(db: Db, ownerId: string, id: string): Promise<Media> {
  const notFound = ApiError.notFound("Ce média est introuvable.");
  if (!idSchema.safeParse(id).success) throw notFound;
  const [item] = await db
    .select()
    .from(media)
    .where(and(eq(media.id, id), eq(media.ownerId, ownerId)));
  if (!item) throw notFound;
  return item;
}
