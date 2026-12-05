/**
 * What the worker needs from object storage: read an original, write a
 * derivative. S3 in the app (`s3-media-storage.ts`), memory in tests.
 */
export interface MediaStorage {
  /**
   * Copies the original at `key` (originals bucket) to the local file `path`
   * and returns its SHA-256 in hex. Throws `OriginalMissingError` if absent.
   */
  downloadOriginal(key: string, path: string): Promise<{ sha256: string }>;
  /** Writes a derivative to the derived bucket, replacing any previous one. */
  putDerived(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Same, streamed from the local file `path` (video segments). */
  putDerivedFile(key: string, path: string, contentType: string): Promise<void>;
  /** Reads a derivative back; null when absent. */
  getDerived(key: string): Promise<Buffer | null>;
}

/** The media's original is not in the bucket: nothing to process. */
export class OriginalMissingError extends Error {
  constructor(key: string) {
    super(`Original not found: ${key}`);
    this.name = "OriginalMissingError";
  }
}

/** Derived objects of a media live under `{mediaId}/` (spec, « Clés S3 »). */
export function derivedKey(mediaId: string, kind: string): string {
  return `${mediaId}/${kind}`;
}
