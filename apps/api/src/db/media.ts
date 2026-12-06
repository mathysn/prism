import { type Db, type Media, type MediaVariant, media, mediaVariants } from "@prism/db";
import { type MediaSort, type MediaType, type Media as MediaDto, idSchema } from "@prism/shared";
import { type SQL, and, asc, count, desc, eq, gt, like, lt, or } from "drizzle-orm";
import { z } from "zod";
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

/**
 * Position in a folder's grid, after the last media of a page: its date
 * (newest first) or its name key (A to Z), then its id. Opaque to the front;
 * it names its order, so that it never continues another one.
 */
export type MediaCursor =
  { sort: "date"; takenAt: Date; id: string } | { sort: "name"; nameKey: string; id: string };

const cursorSchema = z.union([
  z.tuple([z.literal("date"), z.iso.datetime(), idSchema]),
  z.tuple([z.literal("name"), z.string(), idSchema]),
]);

export function encodeMediaCursor(cursor: MediaCursor): string {
  const position = cursor.sort === "date" ? cursor.takenAt.toISOString() : cursor.nameKey;
  return Buffer.from(JSON.stringify([cursor.sort, position, cursor.id]), "utf8").toString(
    "base64url",
  );
}

/** Null when the cursor was not made by `encodeMediaCursor` for this order. */
export function decodeMediaCursor(cursor: string, sort: MediaSort): MediaCursor | null {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = cursorSchema.safeParse(json);
  if (!parsed.success || parsed.data[0] !== sort) return null;
  const [, position, id] = parsed.data;
  return sort === "date"
    ? { sort, takenAt: new Date(position), id }
    : { sort, nameKey: position, id };
}

function cursorOf(row: Media, sort: MediaSort): MediaCursor {
  return sort === "date"
    ? { sort, takenAt: row.takenAt, id: row.id }
    : { sort, nameKey: row.nameKey, id: row.id };
}

/** Media of a page with the S3 key of its thumbnail, if made. */
export interface GridMedia {
  media: Media;
  thumbKey: string | null;
}

/**
 * Media after `at` in the grid's order (newest first, or by name), or before
 * it with `side: "before"`.
 */
function sideOf(at: MediaCursor, side: "after" | "before") {
  if (at.sort === "date") {
    // Newest first: after = older.
    const beyond = side === "after" ? lt : gt;
    return or(
      beyond(media.takenAt, at.takenAt),
      and(eq(media.takenAt, at.takenAt), beyond(media.id, at.id)),
    );
  }
  const beyond = side === "after" ? gt : lt;
  return or(
    beyond(media.nameKey, at.nameKey),
    and(eq(media.nameKey, at.nameKey), beyond(media.id, at.id)),
  );
}

/** The grid's order, or its reverse (walking back from a media). */
function orderOf(sort: MediaSort, reverse = false) {
  // By date the newest come first; by name, A to Z.
  const direction = (sort === "name") !== reverse ? asc : desc;
  return sort === "date"
    ? [direction(media.takenAt), direction(media.id)]
    : [direction(media.nameKey), direction(media.id)];
}

/** A folder's media with their thumbnail key, owner checked again in the query. */
function selectGridMedia(db: Db, where: SQL | undefined) {
  return db
    .select({ media, thumbKey: mediaVariants.s3Key })
    .from(media)
    .leftJoin(
      mediaVariants,
      and(eq(mediaVariants.mediaId, media.id), eq(mediaVariants.kind, "thumb")),
    )
    .where(where);
}

/**
 * One page of a folder's media, in the order asked: newest first or by name.
 * The caller has checked that the folder is the owner's; `ownerId` stays in
 * the query all the same.
 */
export async function listFolderMedia(
  db: Db,
  input: {
    ownerId: string;
    folderId: string;
    sort: MediaSort;
    after: MediaCursor | null;
    limit: number;
  },
): Promise<{ items: GridMedia[]; next: MediaCursor | null }> {
  const { ownerId, folderId, sort, after, limit } = input;
  const rows = await selectGridMedia(
    db,
    and(
      eq(media.ownerId, ownerId),
      eq(media.folderId, folderId),
      after ? sideOf(after, "after") : undefined,
    ),
  )
    .orderBy(...orderOf(sort))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    next: rows.length > limit && last ? cursorOf(last.media, sort) : null,
  };
}

/** A media's place in its folder's grid: see `mediaSiblingsSchema`. */
export interface MediaPlace {
  index: number;
  total: number;
  previous: GridMedia[];
  next: GridMedia[];
}

/**
 * Where `row` sits in its folder's grid in the order `sort`: how many media
 * come before it, how many the folder has, and its nearest `limit`
 * neighbors on each side (nearest first). Each query walks the grid's index.
 */
export async function mediaPlace(
  db: Db,
  input: { row: Media; sort: MediaSort; limit: number },
): Promise<MediaPlace> {
  const { row, sort, limit } = input;
  const at = cursorOf(row, sort);
  const inFolder = and(eq(media.ownerId, row.ownerId), eq(media.folderId, row.folderId));
  const [previous, next, [before], [all]] = await Promise.all([
    selectGridMedia(db, and(inFolder, sideOf(at, "before")))
      .orderBy(...orderOf(sort, true))
      .limit(limit),
    selectGridMedia(db, and(inFolder, sideOf(at, "after")))
      .orderBy(...orderOf(sort))
      .limit(limit),
    db
      .select({ value: count() })
      .from(media)
      .where(and(inFolder, sideOf(at, "before"))),
    db.select({ value: count() }).from(media).where(inFolder),
  ]);
  return { index: before?.value ?? 0, total: all?.value ?? 1, previous, next };
}

/** The derivatives of a media (the caller checked it is the user's). */
export function listMediaVariants(db: Db, mediaId: string): Promise<MediaVariant[]> {
  return db.select().from(mediaVariants).where(eq(mediaVariants.mediaId, mediaId));
}

/** A media row as the API shows it. */
export function toMediaDto(row: Media, thumbUrl: string | null = null): MediaDto {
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
    thumbUrl,
    status: row.status,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}
