import { type Db, type Media, media } from "@prism/db";
import { type MediaType, type Media as MediaDto, idSchema } from "@prism/shared";
import { and, desc, eq, like, lt, or } from "drizzle-orm";
import { availableFilename, splitExtension } from "../uploads/available-filename";
import { isUniqueViolation } from "./pg-errors";

/** Gives up after this many lost races for the same name (never seen in practice). */
const MAX_NAME_ATTEMPTS = 10;

/** `value` for a LIKE pattern: `%`, `_` and `\` match themselves. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Names of the folder that `availableFilename` could clash with: `name` and its « (n) » forms. */
async function takenNames(db: Db, folderId: string, filename: string): Promise<Set<string>> {
  const [base] = splitExtension(filename);
  const rows = await db
    .select({ filename: media.filename })
    .from(media)
    .where(and(eq(media.folderId, folderId), like(media.filename, `${escapeLike(base)}%`)));
  return new Set(rows.map((row) => row.filename));
}

export interface UploadedMediaInput {
  id: string;
  ownerId: string;
  folderId: string;
  type: MediaType;
  filename: string;
  sizeBytes: number;
  mime: string;
  /** Where the upload wrote the original: its tus id. */
  originalKey: string;
  /** Date until the EXIF is read: the file's modification date, else now. */
  takenAt: Date;
}

/**
 * Creates the `pending` media of a finished upload, under the first free name
 * of its folder (« IMG (1).jpg »…). Idempotent: a media that already exists
 * with this id is returned as is. Two uploads racing for the same name meet
 * on the `(folder_id, filename)` constraint, and the loser takes the next one.
 */
export async function createUploadedMedia(db: Db, input: UploadedMediaInput): Promise<Media> {
  for (let attempt = 0; attempt < MAX_NAME_ATTEMPTS; attempt++) {
    const [existing] = await db.select().from(media).where(eq(media.id, input.id));
    if (existing) return existing;
    const taken = await takenNames(db, input.folderId, input.filename);
    try {
      const [created] = await db
        .insert(media)
        .values({ ...input, filename: availableFilename(input.filename, taken), status: "pending" })
        .returning();
      if (!created) throw new Error(`Media ${input.id} was not inserted`);
      return created;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error(`No free name for ${input.filename} in folder ${input.folderId}`);
}

/** Position in a folder's media, newest first: `takenAt` then id. Opaque to the front. */
interface MediaCursor {
  takenAt: Date;
  id: string;
}

export function encodeMediaCursor({ takenAt, id }: MediaCursor): string {
  return Buffer.from(`${takenAt.toISOString()}|${id}`, "utf8").toString("base64url");
}

/** Null when the cursor was not made by `encodeMediaCursor`. */
export function decodeMediaCursor(cursor: string): MediaCursor | null {
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (!iso || !id || !idSchema.safeParse(id).success) return null;
  const takenAt = new Date(iso);
  return Number.isNaN(takenAt.getTime()) ? null : { takenAt, id };
}

/**
 * One page of a folder's media, newest first. The caller has checked that
 * the folder is the owner's; `ownerId` stays in the query all the same.
 */
export async function listFolderMedia(
  db: Db,
  input: { ownerId: string; folderId: string; after: MediaCursor | null; limit: number },
): Promise<{ items: Media[]; next: MediaCursor | null }> {
  const { ownerId, folderId, after, limit } = input;
  const rows = await db
    .select()
    .from(media)
    .where(
      and(
        eq(media.ownerId, ownerId),
        eq(media.folderId, folderId),
        after
          ? or(
              lt(media.takenAt, after.takenAt),
              and(eq(media.takenAt, after.takenAt), lt(media.id, after.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(media.takenAt), desc(media.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    next: rows.length > limit && last ? { takenAt: last.takenAt, id: last.id } : null,
  };
}

/** A media row as the API shows it. */
export function toMediaDto(row: Media): MediaDto {
  return {
    id: row.id,
    folderId: row.folderId,
    type: row.type,
    filename: row.filename,
    sizeBytes: row.sizeBytes,
    mime: row.mime,
    width: row.width,
    height: row.height,
    durationS: row.durationS,
    takenAt: row.takenAt.toISOString(),
    blurhash: row.blurhash,
    status: row.status,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}
