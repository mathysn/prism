import { crc32, deflateSync } from "node:zlib";
import { type Db, type Folder, folders, media, mediaVariants, users } from "@prism/db";
import { and, eq } from "drizzle-orm";
import { createFolder, ensureRootFolder } from "./folders";

/** Name of the folder of the grid seed, under the account's root. */
export const GRID_FOLDER_NAME = "Grille de démo";

/** Distinct thumbnails of the seed: many media share each one. */
export const GRID_THUMB_COUNT = 24;

/** Key of seed thumbnail `index` in the derived bucket. */
export function gridThumbKey(index: number): string {
  return `seed-grid/thumb-${String(index).padStart(2, "0")}`;
}

/** Blurhashes of the seed (valid 4 × 3 hashes, as the worker makes). */
const BLURHASHES = [
  "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
  "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
  "LGF5]+Yk^6#M@-5c,1J5@[or[Q6.",
] as const;

/**
 * Thumbnail `index` of the seed: a 400 × 400 PNG with a gradient of its own
 * color (a real thumbnail is a WebP; the browser draws both the same way).
 */
export function gridThumbPng(index: number): Buffer {
  const size = 400;
  const hue = (index * 360) / GRID_THUMB_COUNT;
  const [r, g, b] = [0, 120, 240].map(
    (shift) => 0.5 + 0.5 * Math.cos(((hue + shift) * Math.PI) / 180),
  ) as [number, number, number];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    for (let x = 0; x < size; x++) {
      const light = 0.45 + 0.55 * ((x + y) / (2 * size));
      raw[row + 1 + x * 3] = Math.round(255 * r * light);
      raw[row + 2 + x * 3] = Math.round(255 * g * light);
      raw[row + 3 + x * 3] = Math.round(255 * b * light);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Rows inserted per statement. */
const BATCH = 1000;

/**
 * A folder of `count` ready media for the account `email`, to try the grid
 * (US-16): one photo in twelve is a video with a duration, dates spread over
 * three years, thumbnails shared from `GRID_THUMB_COUNT` keys that the caller
 * uploads. Returns null when the folder already exists (nothing is changed).
 */
export async function seedGrid(
  db: Db,
  { email, count }: { email: string; count: number },
): Promise<{ folder: Folder; created: boolean } | null> {
  const [owner] = await db.select().from(users).where(eq(users.email, email));
  if (!owner) return null;
  const root = await ensureRootFolder(db, owner.id);
  const [existing] = await db
    .select()
    .from(folders)
    .where(and(eq(folders.parentId, root.id), eq(folders.name, GRID_FOLDER_NAME)));
  if (existing) return { folder: existing, created: false };
  const folder = await createFolder(db, {
    ownerId: owner.id,
    parentId: root.id,
    name: GRID_FOLDER_NAME,
  });

  const newest = Date.UTC(2026, 10, 30, 18);
  const step = Math.floor((3 * 365 * 24 * 3600 * 1000) / Math.max(count, 1));
  for (let start = 0; start < count; start += BATCH) {
    const rows = Array.from({ length: Math.min(BATCH, count - start) }, (_, offset) => {
      const i = start + offset;
      const video = i % 12 === 5;
      const id = crypto.randomUUID();
      const filename = `${video ? "VID" : "IMG"}_${String(i + 1).padStart(5, "0")}.${video ? "mp4" : "jpg"}`;
      return {
        id,
        ownerId: owner.id,
        folderId: folder.id,
        type: video ? ("video" as const) : ("photo" as const),
        filename,
        sizeBytes: video ? 48_000_000 : 3_200_000,
        mime: video ? "video/mp4" : "image/jpeg",
        originalKey: `${owner.id}/${id}/${filename}`,
        width: 4032,
        height: 3024,
        durationS: video ? 5 + (i % 300) : null,
        takenAt: new Date(newest - i * step),
        blurhash: BLURHASHES[i % BLURHASHES.length] ?? null,
        status: "ready" as const,
      };
    });
    await db.insert(media).values(rows);
    await db.insert(mediaVariants).values(
      rows.map((row, offset) => ({
        mediaId: row.id,
        kind: "thumb" as const,
        s3Key: gridThumbKey((start + offset) % GRID_THUMB_COUNT),
        mime: "image/png",
        width: 400,
        height: 400,
        sizeBytes: null,
      })),
    );
  }
  return { folder, created: true };
}
