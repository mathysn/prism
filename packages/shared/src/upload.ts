import type { MediaType } from "./media";

/**
 * What can be uploaded: the only place that lists accepted formats and the
 * size limit. Read by Uppy restrictions (web), the tus server (api) and the
 * worker. Adding a format here means the worker must know how to process it.
 */

/** 10 GiB per file. */
export const MAX_UPLOAD_BYTES = 10 * 1024 ** 3;

interface AcceptedFormat {
  readonly type: MediaType;
  readonly extensions: readonly string[];
}

/** Accepted MIME types, with the media type they produce and their extensions. */
export const acceptedFormats = {
  "image/jpeg": { type: "photo", extensions: [".jpg", ".jpeg"] },
  "image/png": { type: "photo", extensions: [".png"] },
  "image/webp": { type: "photo", extensions: [".webp"] },
  "image/heic": { type: "photo", extensions: [".heic"] },
  "image/heif": { type: "photo", extensions: [".heif"] },
  "image/gif": { type: "photo", extensions: [".gif"] },
  "video/mp4": { type: "video", extensions: [".mp4", ".m4v"] },
  "video/quicktime": { type: "video", extensions: [".mov"] },
  "video/x-matroska": { type: "video", extensions: [".mkv"] },
} as const satisfies Record<string, AcceptedFormat>;

export type AcceptedMime = keyof typeof acceptedFormats;

export function isAcceptedMime(mime: string): mime is AcceptedMime {
  return Object.hasOwn(acceptedFormats, mime);
}

export const ACCEPTED_MIME_TYPES: readonly AcceptedMime[] =
  Object.keys(acceptedFormats).filter(isAcceptedMime);

const mimeByExtension = new Map<string, AcceptedMime>(
  ACCEPTED_MIME_TYPES.flatMap((mime) =>
    acceptedFormats[mime].extensions.map((extension) => [extension, mime] as const),
  ),
);

export const ACCEPTED_EXTENSIONS: readonly string[] = [...mimeByExtension.keys()];

/**
 * For `<input accept>` and Uppy's `allowedFileTypes`: MIME types plus
 * extensions, because browsers often report HEIC and MKV with an empty type.
 */
export const ACCEPTED_FILE_TYPES: readonly string[] = [
  ...ACCEPTED_MIME_TYPES,
  ...ACCEPTED_EXTENSIONS,
];

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot <= 0 ? "" : filename.slice(dot).toLowerCase();
}

/**
 * Resolves the accepted MIME type of a file from its declared type, or from
 * its extension when the browser sent none (or `application/octet-stream`).
 * Returns null when the file is not accepted.
 */
export function resolveAcceptedMime(filename: string, declaredMime = ""): AcceptedMime | null {
  const mime = declaredMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (isAcceptedMime(mime)) return mime;
  if (mime !== "" && mime !== "application/octet-stream") return null;
  return mimeByExtension.get(extensionOf(filename)) ?? null;
}

/** Photo or video, from an accepted MIME type. */
export function mediaTypeOf(mime: AcceptedMime): MediaType {
  return acceptedFormats[mime].type;
}

export type UploadRejection = "unsupported_type" | "too_large" | "empty";

/** Checks a file before upload; null when it can be sent. */
export function checkUpload(file: {
  name: string;
  type?: string;
  size: number;
}): UploadRejection | null {
  if (resolveAcceptedMime(file.name, file.type) === null) return "unsupported_type";
  if (file.size <= 0) return "empty";
  if (file.size > MAX_UPLOAD_BYTES) return "too_large";
  return null;
}
