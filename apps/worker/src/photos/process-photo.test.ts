import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { UnreadablePhotoError } from "./errors";
import { type ProcessedPhoto, processPhoto } from "./process-photo";
import { fixture } from "./testing/fixtures";

const options = { timeZone: "Europe/Paris", now: new Date("2026-12-05T12:00:00Z") };

function variant(photo: ProcessedPhoto, kind: string) {
  const found = photo.variants.find((v) => v.kind === kind);
  if (!found) throw new Error(`no ${kind} variant`);
  return found;
}

/** RGB of a pixel of an encoded image. */
async function pixel(body: Buffer, x: number, y: number) {
  const { data, info } = await sharp(body)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

const isRed = ([r = 0, g = 0, b = 0]: (number | undefined)[]) => r > 180 && g < 90 && b < 90;
const isBlue = ([r = 0, , b = 0]: (number | undefined)[]) => b > 180 && r < 90;

describe("processPhoto", () => {
  it("turns a JPEG upright (EXIF orientation 6) and reads its EXIF", async () => {
    const photo = await processPhoto(fixture("rotated.jpg"), options);
    // Stored 3000 x 2000 with orientation 6: upright, 2000 x 3000, red on top.
    expect(photo).toMatchObject({ width: 2000, height: 3000, decoder: "sharp" });
    expect(photo.takenAt?.toISOString()).toBe("2024-07-14T16:32:05.250Z");
    expect(photo.lat).toBeCloseTo(48.8584, 4);
    expect(photo.exif).toMatchObject({ Make: "Canon", Orientation: 6 });

    const thumb = variant(photo, "thumb");
    expect(thumb).toMatchObject({ mime: "image/webp", width: 400, height: 600 });
    expect(isRed(await pixel(thumb.body, 200, 20))).toBe(true);
    expect(isBlue(await pixel(thumb.body, 200, 580))).toBe(true);

    for (const kind of ["preview_avif", "preview_webp"]) {
      const preview = variant(photo, kind);
      expect(preview).toMatchObject({ width: 1365, height: 2048 });
      const metadata = await sharp(preview.body).metadata();
      expect(metadata.format).toBe(kind === "preview_avif" ? "heif" : "webp");
      expect(metadata.width).toBe(1365);
      // Derivatives carry no EXIF (no GPS position in what may be shared).
      expect(metadata.exif).toBeUndefined();
      expect(metadata.orientation).toBeUndefined();
    }
    expect(variant(photo, "preview_avif").mime).toBe("image/avif");
    expect(isRed(await pixel(variant(photo, "preview_webp").body, 600, 50))).toBe(true);
  });

  it("decodes a HEIC and keeps its EXIF date", async () => {
    const photo = await processPhoto(fixture("photo.heic"), options);
    expect(photo).toMatchObject({ width: 1200, height: 900 });
    expect(photo.takenAt?.toISOString()).toBe("2025-03-02T08:15:00.000Z");
    expect(photo.exif).toMatchObject({ Make: "Apple", Model: "iPhone 15" });

    const thumb = variant(photo, "thumb");
    expect(thumb).toMatchObject({ width: 533, height: 400 });
    expect(isRed(await pixel(thumb.body, 260, 20))).toBe(true);
    expect(isBlue(await pixel(thumb.body, 260, 380))).toBe(true);
    expect(variant(photo, "preview_webp")).toMatchObject({ width: 1200, height: 900 });
    // Opaque photo: no alpha channel added by the raw decoding.
    expect((await sharp(thumb.body).metadata()).hasAlpha).toBe(false);
  });

  it("processes a PNG without EXIF, never enlarged", async () => {
    const photo = await processPhoto(fixture("no-exif.png"), options);
    expect(photo).toMatchObject({
      width: 800,
      height: 500,
      takenAt: null,
      exif: null,
      lat: null,
      lng: null,
    });
    expect(variant(photo, "thumb")).toMatchObject({ width: 640, height: 400 });
    expect(variant(photo, "preview_avif")).toMatchObject({ width: 800, height: 500 });
  });

  it("computes a blurhash from the upright image", async () => {
    const photo = await processPhoto(fixture("rotated.jpg"), options);
    // 3 x 4 components for a portrait image: 4 + 2 * 12 = 28 characters.
    expect(photo.blurhash).toMatch(/^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]{28}$/);
    expect((await processPhoto(fixture("no-exif.png"), options)).blurhash).toHaveLength(28);
  });

  it("refuses a file that is not an image, or a truncated one", async () => {
    const notImage = join(tmpdir(), `prism-not-image-${String(process.pid)}.jpg`);
    await writeFile(notImage, "not a photo at all");
    await expect(processPhoto(notImage, options)).rejects.toBeInstanceOf(UnreadablePhotoError);

    const jpeg = await readFile(fixture("rotated.jpg"));
    const truncated = join(tmpdir(), `prism-truncated-${String(process.pid)}.jpg`);
    await writeFile(truncated, jpeg.subarray(0, 4000));
    await expect(processPhoto(truncated, options)).rejects.toBeInstanceOf(UnreadablePhotoError);
  });
});
