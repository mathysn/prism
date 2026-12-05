import type { VariantKind } from "@prism/shared";
import { encode as encodeBlurhash } from "blurhash";
import type { OutputInfo, Sharp } from "sharp";
import { openPhoto } from "./decode";
import { UnreadablePhotoError } from "./errors";
import { type ExifSummary, readExif } from "./exif";
import { type Size, previewSize, thumbSize } from "./sizes";

export interface PhotoVariant {
  kind: VariantKind;
  body: Buffer;
  mime: string;
  width: number;
  height: number;
}

export interface ProcessedPhoto {
  /** Upright size of the original. */
  width: number;
  height: number;
  /** EXIF shooting date; null keeps the date the upload gave. */
  takenAt: Date | null;
  exif: ExifSummary | null;
  lat: number | null;
  lng: number | null;
  blurhash: string;
  variants: PhotoVariant[];
  decoder: "sharp" | "libheif-js";
}

/** Small side of the image the blurhash is computed from: enough for 4 x 3 components. */
const BLURHASH_SOURCE = 32;

export async function blurhashOf(image: Sharp): Promise<string> {
  let pixels: { data: Buffer; info: OutputInfo };
  try {
    pixels = await image
      .clone()
      .resize(BLURHASH_SOURCE, BLURHASH_SOURCE, { fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch (error) {
    // First full decode of the file: a truncated or corrupt one fails here.
    throw new UnreadablePhotoError(error);
  }
  const { width, height } = pixels.info;
  const data = new Uint8ClampedArray(
    pixels.data.buffer,
    pixels.data.byteOffset,
    pixels.data.length,
  );
  // More components along the long side.
  const [x, y] = width >= height ? [4, 3] : [3, 4];
  return encodeBlurhash(data, width, height, x, y);
}

export async function render(
  image: Sharp,
  kind: VariantKind,
  size: Size,
  format: (pipeline: Sharp) => Sharp,
  mime: string,
): Promise<PhotoVariant> {
  // No withMetadata(): EXIF and GPS stay out of the derivatives, which may be
  // shared later (US-25); colours are converted to sRGB.
  const { data, info } = await format(
    image.clone().resize(size.width, size.height, { fit: "fill" }),
  ).toBuffer({ resolveWithObject: true });
  return { kind, body: data, mime, width: info.width, height: info.height };
}

/**
 * Prepares a photo for the gallery: EXIF (date, GPS, camera), upright
 * thumbnail (WebP, 400 px on the short side), previews (AVIF and WebP,
 * 2048 px on the long side) and blurhash. Pure: reads the file, touches
 * nothing else. HEIC included (see `decode.ts`).
 */
export async function processPhoto(
  path: string,
  options: { timeZone: string; now?: Date },
): Promise<ProcessedPhoto> {
  const photo = await openPhoto(path);
  const [exif, blurhash] = await Promise.all([
    readExif(photo.exif, options.timeZone, options.now),
    blurhashOf(photo.image),
  ]);
  const preview = previewSize(photo.size);
  const variants = await Promise.all([
    render(
      photo.image,
      "thumb",
      thumbSize(photo.size),
      (p) => p.webp({ quality: 75 }),
      "image/webp",
    ),
    render(
      photo.image,
      "preview_avif",
      preview,
      (p) => p.avif({ quality: 55, effort: 4 }),
      "image/avif",
    ),
    render(photo.image, "preview_webp", preview, (p) => p.webp({ quality: 80 }), "image/webp"),
  ]);
  return {
    width: photo.size.width,
    height: photo.size.height,
    ...exif,
    blurhash,
    variants,
    decoder: photo.decoder,
  };
}
