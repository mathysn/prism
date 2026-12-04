import { z } from "zod";
import type { MediaType } from "./media";
import { idSchema } from "./primitives";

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

/** What the panel and the API say about a refused file: a short status and a sentence. */
export const uploadRejectionMessages: Record<UploadRejection, { short: string; long: string }> = {
  unsupported_type: {
    short: "Format refusé",
    long: "Ce format n'est pas pris en charge. Formats acceptés : JPEG, PNG, WebP, HEIC, GIF, MP4, MOV et MKV.",
  },
  too_large: {
    short: "Trop volumineux",
    long: "Ce fichier dépasse 10 Go, la taille maximale d'un import.",
  },
  empty: { short: "Fichier vide", long: "Ce fichier est vide." },
};

/** Route of the tus server (`POST /uploads`, then `HEAD|PATCH|DELETE /uploads/:id`). */
export const UPLOADS_PATH = "/uploads";

/** Longest file name kept, in characters, like a folder name. */
export const FILENAME_MAX_LENGTH = 255;

/**
 * tus `Upload-Metadata` of a file, as the web client sends it (values are
 * strings, null when empty). `filename` and `filetype` are filled from the file by Uppy;
 * `lastModified` (milliseconds since 1970) dates the media until its EXIF is
 * read. US-11 adds `relativePath` for whole folders.
 */
export const uploadMetadataSchema = z.object({
  folderId: idSchema,
  filename: z
    .string()
    .transform((value) => value.normalize("NFC").trim())
    .pipe(
      z
        .string()
        .min(1, "Le fichier n'a pas de nom.")
        .refine((value) => Array.from(value).length <= FILENAME_MAX_LENGTH, {
          error: `Le nom du fichier ne peut pas dépasser ${FILENAME_MAX_LENGTH} caractères.`,
        }),
    ),
  // tus reads an empty value as null (a browser that knows no type for HEIC sends "").
  filetype: z
    .string()
    .nullish()
    .transform((value) => value ?? ""),
  lastModified: z
    .string()
    .regex(/^\d{1,15}$/)
    .nullish()
    .transform((value) => (value ? Number(value) : undefined)),
});
export type UploadMetadataInput = z.input<typeof uploadMetadataSchema>;
export type UploadMetadata = z.output<typeof uploadMetadataSchema>;
