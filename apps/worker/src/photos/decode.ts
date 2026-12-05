import { readFile } from "node:fs/promises";
import decodeHeic from "heic-decode";
import sharp, { type Metadata, type Sharp, type SharpOptions } from "sharp";
import { UnreadablePhotoError } from "./errors";
import type { Size } from "./sizes";

/**
 * HEIC is HEIF with HEVC images. sharp's prebuilt libvips reads HEIF with AV1
 * (AVIF) only: HEVC needs libde265, left out for patent reasons. So HEIC is
 * decoded by libheif compiled to WebAssembly (heic-decode, libheif-js), unless
 * sharp runs on a system libvips built with libde265, which lists `.heic`.
 */
export const SHARP_DECODES_HEIC = sharp.format.heif.input.fileSuffix?.includes(".heic") ?? false;

/** Lenient with the small defects of camera files, strict on broken ones. */
const INPUT_OPTIONS: SharpOptions = { failOn: "error", autoOrient: true };

export interface OpenedPhoto {
  /** Upright pixels (EXIF orientation applied), ready to be cloned per output. */
  image: Sharp;
  /** Upright size. */
  size: Size;
  /** EXIF block as stored in the file (`Exif\0\0` + TIFF), if any. */
  exif: Buffer | undefined;
  decoder: "sharp" | "libheif-js";
}

async function openHeic(path: string, hasAlpha: boolean, exif: Buffer | undefined) {
  let decoded: Awaited<ReturnType<typeof decodeHeic>>;
  try {
    decoded = await decodeHeic({ buffer: await readFile(path) });
  } catch (error) {
    throw new UnreadablePhotoError(error);
  }
  const { width, height, data } = decoded;
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  // libheif applies the HEIF rotation and mirroring (irot, imir) itself; the
  // EXIF orientation of a HEIC is informative only and must not be applied again.
  const image = sharp(pixels, { raw: { width, height, channels: 4 } });
  return {
    image: hasAlpha ? image : image.removeAlpha(),
    size: { width, height },
    exif,
    decoder: "libheif-js",
  } satisfies OpenedPhoto;
}

/** Opens a photo file for processing; `UnreadablePhotoError` if it is not an image sharp can read. */
export async function openPhoto(path: string): Promise<OpenedPhoto> {
  let metadata: Metadata;
  try {
    metadata = await sharp(path, INPUT_OPTIONS).metadata();
  } catch (error) {
    throw new UnreadablePhotoError(error);
  }
  if (metadata.format === "heif" && metadata.compression === "hevc" && !SHARP_DECODES_HEIC) {
    return openHeic(path, metadata.hasAlpha, metadata.exif);
  }
  return {
    image: sharp(path, INPUT_OPTIONS),
    size: metadata.autoOrient,
    exif: metadata.exif,
    decoder: "sharp",
  };
}
