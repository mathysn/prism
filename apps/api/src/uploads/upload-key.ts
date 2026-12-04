import { FILENAME_MAX_LENGTH } from "@prism/shared";

/**
 * Where an original goes in the originals bucket: `{ownerId}/{mediaId}/{name}`
 * (spec, "Clés S3"). The key is also the tus upload id, so the S3 store
 * writes the file there directly; it never depends on folders, so renaming
 * or moving a folder leaves it alone. The S3 store keeps its `.info` (and
 * `.part` while uploading) objects next to it.
 */

/** Stand-in when nothing usable is left of the file name. */
const FALLBACK_NAME = "fichier";

// Separators, controls and characters that S3 or file systems handle badly.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f/\\]/g;

/** The file name as written in the key: NFC, no separators, bounded length. */
export function objectName(filename: string): string {
  const cleaned = filename.normalize("NFC").replace(UNSAFE_CHARS, "_").trim();
  const name = Array.from(cleaned).slice(-FILENAME_MAX_LENGTH).join("");
  // "." and ".." would read as path segments.
  return name === "" || /^\.+$/.test(name) ? FALLBACK_NAME : name;
}

export interface OriginalKey {
  ownerId: string;
  mediaId: string;
  name: string;
}

export function originalKey({ ownerId, mediaId, name }: OriginalKey): string {
  return `${ownerId}/${mediaId}/${objectName(name)}`;
}

/** Splits a key built by `originalKey`; null for anything else. */
export function parseOriginalKey(key: string): OriginalKey | null {
  const [ownerId, mediaId, ...rest] = key.split("/");
  const name = rest.join("/");
  if (!ownerId || !mediaId || name === "" || rest.length !== 1) return null;
  return { ownerId, mediaId, name };
}

/**
 * The key has slashes, so the upload URL carries it in base64url
 * (`/uploads/<encoded>`), one path segment.
 */
export function encodeUploadId(key: string): string {
  return Buffer.from(key, "utf8").toString("base64url");
}

export function decodeUploadId(segment: string): string | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) return undefined;
  const key = Buffer.from(segment, "base64url").toString("utf8");
  return parseOriginalKey(key) ? key : undefined;
}
