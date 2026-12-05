import { z } from "zod";
import { folderNameSchema } from "./folder";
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
 * Other names browsers give accepted formats: Chrome says `video/matroska`
 * for MKV (the registered type), Safari `video/x-m4v` for M4V.
 */
const MIME_ALIASES: Readonly<Record<string, AcceptedMime>> = {
  "video/matroska": "video/x-matroska",
  "video/x-m4v": "video/mp4",
  "image/jpg": "image/jpeg",
};

/**
 * Resolves the accepted MIME type of a file from its declared type, or from
 * its extension when the browser sent none (or `application/octet-stream`).
 * Returns null when the file is not accepted.
 */
export function resolveAcceptedMime(filename: string, declaredMime = ""): AcceptedMime | null {
  const mime = declaredMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (isAcceptedMime(mime)) return mime;
  if (Object.hasOwn(MIME_ALIASES, mime)) return MIME_ALIASES[mime] ?? null;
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
 * System entries never imported, compared without case: Windows thumbnails
 * and folder settings, recycle bins, and the `__MACOSX` folder of zips.
 * Anything whose name starts with a dot (`.DS_Store`, `._IMG_0001.jpg`,
 * `.Spotlight-V100`) is hidden and skipped as well.
 */
const SYSTEM_ENTRY_NAMES = new Set([
  "thumbs.db",
  "ehthumbs.db",
  "desktop.ini",
  "$recycle.bin",
  "system volume information",
  "__macosx",
]);

/** Whether a file or folder of an import is hidden or system, and so skipped. */
export function isIgnoredEntryName(name: string): boolean {
  return name.startsWith(".") || SYSTEM_ENTRY_NAMES.has(name.toLowerCase());
}

/** The names of a relative path (`Japon/Kyoto/IMG_0001.jpg`), empty segments dropped. */
export function splitRelativePath(relativePath: string): string[] {
  return relativePath.split("/").filter((segment) => segment !== "");
}

/**
 * Whether a file of an import is skipped: its name or one of the folders of
 * its relative path is hidden or system.
 */
export function isIgnoredUpload(file: { name: string; relativePath?: string | null }): boolean {
  if (isIgnoredEntryName(file.name)) return true;
  return splitRelativePath(file.relativePath ?? "").some(isIgnoredEntryName);
}

/** Deepest folder an import can create below its target. */
export const MAX_UPLOAD_DEPTH = 32;

export const IGNORED_UPLOAD_MESSAGE = "Les fichiers cachés et système ne sont pas importés.";

/**
 * `relativePath` of a file of a whole folder (`Japon/Kyoto/IMG_0001.jpg`,
 * file name last, as `webkitRelativePath` gives it), parsed into the folders
 * to find or create below the target, from the top down (`["Japon", "Kyoto"]`).
 * Empty for a lone file. Each folder follows the rules of a folder name.
 */
const relativePathSchema = z
  .string()
  .nullish()
  .transform((value, ctx): string[] => {
    const segments = splitRelativePath(value ?? "");
    if (segments.some(isIgnoredEntryName)) {
      ctx.addIssue({ code: "custom", message: IGNORED_UPLOAD_MESSAGE });
      return z.NEVER;
    }
    const directories = segments.slice(0, -1);
    if (directories.length > MAX_UPLOAD_DEPTH) {
      ctx.addIssue({
        code: "custom",
        message: `Un import ne peut pas recréer plus de ${String(MAX_UPLOAD_DEPTH)} niveaux de dossiers.`,
      });
      return z.NEVER;
    }
    const names: string[] = [];
    for (const directory of directories) {
      const name = folderNameSchema.safeParse(directory);
      if (!name.success) {
        ctx.addIssue({
          code: "custom",
          message: `Dossier « ${directory} » : ${name.error.issues[0]?.message ?? "nom invalide."}`,
        });
        return z.NEVER;
      }
      names.push(name.data);
    }
    return names;
  });

/**
 * tus `Upload-Metadata` of a file, as the web client sends it (values are
 * strings, null when empty). `filename` and `filetype` are filled from the file by Uppy;
 * `lastModified` (milliseconds since 1970) dates the media until its EXIF is
 * read; `relativePath` places a file of a whole folder (US-11) and comes out
 * as `directories`, the folders to find or create below `folderId`.
 */
export const uploadMetadataSchema = z
  .object({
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
          })
          .refine((value) => !isIgnoredEntryName(value), { error: IGNORED_UPLOAD_MESSAGE }),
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
    relativePath: relativePathSchema,
  })
  .transform(({ relativePath, ...metadata }) => ({ ...metadata, directories: relativePath }));
export type UploadMetadataInput = z.input<typeof uploadMetadataSchema>;
export type UploadMetadata = z.output<typeof uploadMetadataSchema>;

/**
 * An unfinished upload untouched for this long is abandoned (US-12): the
 * server drops its bytes and its session, and the web app stops offering
 * to resume it.
 */
export const ABANDONED_UPLOAD_AFTER_MS = 7 * 24 * 3600 * 1000;
