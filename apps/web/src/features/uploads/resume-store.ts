import { ABANDONED_UPLOAD_AFTER_MS, UPLOADS_PATH } from "@prism/shared";
import { z } from "zod";
import { apiUrl } from "../../lib/api-client";

/**
 * The tab's memory of unfinished uploads (US-12), in `localStorage` next to
 * the tus fingerprints (`tus::…`, the upload URL of each file). When a tab
 * closes in the middle of an import, the next one lists these files; once
 * the user picks them again, tus finds their fingerprint and resumes each
 * upload where the server stopped.
 */

/** What makes an upload the same one again: target folder and file. */
export interface UploadIdentity {
  folderId: string;
  name: string;
  /** Path below the target for a file of a whole folder, null for a lone file. */
  relativePath: string | null;
  size: number;
  lastModified: number;
}

/**
 * The upload's id in Uppy, hence its tus fingerprint: the same file into the
 * same folder (at the same path) gives the same key in any tab.
 */
export function uploadKey({ folderId, name, relativePath, size, lastModified }: UploadIdentity) {
  return `prism:${folderId}:${String(size)}:${String(lastModified)}:${relativePath ?? name}`;
}

/** URL of the tus endpoint: part of every tus fingerprint. */
export function uploadEndpoint(): string {
  return new URL(apiUrl(UPLOADS_PATH), window.location.origin).href;
}

const unfinishedUploadSchema = z.object({
  key: z.string(),
  folderId: z.string(),
  /** Name of the target folder when the upload started, for the list. */
  folderName: z.string(),
  name: z.string(),
  relativePath: z.string().nullable(),
  size: z.number(),
  lastModified: z.number(),
  startedAt: z.number(),
  /** Last sign of life from the tab sending it; 0 once that tab is gone. */
  seenAt: z.number(),
});
export type UnfinishedUpload = z.infer<typeof unfinishedUploadSchema>;

export const UNFINISHED_UPLOADS_KEY = "prism.uploads.unfinished";
const TUS_PREFIX = "tus::";

const storedTusUploadSchema = z.object({ uploadUrl: z.string().optional() });

/** Storage that never throws: private modes and full quotas only cost the resume. */
function safely<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

export class ResumeStore {
  constructor(
    private readonly storage: Storage | null,
    private readonly endpoint: () => string,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Unfinished uploads, the abandoned ones (7 days without news) left out. */
  list(): UnfinishedUpload[] {
    const storage = this.storage;
    if (!storage) return [];
    const raw = safely(() => storage.getItem(UNFINISHED_UPLOADS_KEY), null);
    if (!raw) return [];
    const parsed = z.array(z.unknown()).safeParse(safely(() => JSON.parse(raw) as unknown, null));
    if (!parsed.success) return [];
    const oldest = this.now() - ABANDONED_UPLOAD_AFTER_MS;
    return parsed.data.flatMap((entry) => {
      const upload = unfinishedUploadSchema.safeParse(entry);
      if (!upload.success) return [];
      return Math.max(upload.data.startedAt, upload.data.seenAt) >= oldest ? [upload.data] : [];
    });
  }

  /** Records an upload that starts (or starts again). */
  save(upload: UnfinishedUpload): void {
    this.#write([...this.list().filter((other) => other.key !== upload.key), upload]);
  }

  /** Marks uploads as alive in this tab (`seenAt`), or as left by it (`seenAt: 0`). */
  mark(keys: ReadonlySet<string>, seenAt: number): void {
    if (keys.size === 0) return;
    this.#write(
      this.list().map((upload) => (keys.has(upload.key) ? { ...upload, seenAt } : upload)),
    );
  }

  /**
   * Forgets an upload, and its tus fingerprints; returns the upload URLs
   * they held, so that the server can drop the bytes.
   */
  remove(key: string): string[] {
    this.#write(this.list().filter((upload) => upload.key !== key));
    const storage = this.storage;
    if (!storage) return [];
    const prefix = `${TUS_PREFIX}tus-${key}-${this.endpoint()}::`;
    const keys = safely(
      () =>
        Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(
          (name): name is string => name?.startsWith(prefix) ?? false,
        ),
      [],
    );
    return keys.flatMap((name) => {
      const raw = safely(() => storage.getItem(name), null);
      safely(() => {
        storage.removeItem(name);
      }, undefined);
      const stored = storedTusUploadSchema.safeParse(
        safely(() => JSON.parse(raw ?? "null") as unknown, null),
      );
      return stored.success && stored.data.uploadUrl ? [stored.data.uploadUrl] : [];
    });
  }

  #write(uploads: UnfinishedUpload[]): void {
    const storage = this.storage;
    if (!storage) return;
    safely(() => {
      if (uploads.length === 0) storage.removeItem(UNFINISHED_UPLOADS_KEY);
      else storage.setItem(UNFINISHED_UPLOADS_KEY, JSON.stringify(uploads));
    }, undefined);
  }
}

/** Asks the server to drop the bytes of an upload that will not be resumed. */
export function terminateUpload(url: string): void {
  void fetch(url, {
    method: "DELETE",
    headers: { "Tus-Resumable": "1.0.0" },
    credentials: "same-origin",
  }).catch(() => undefined);
}
