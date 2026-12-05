import {
  ACCEPTED_FILE_TYPES,
  MAX_UPLOAD_BYTES,
  apiErrorSchema,
  uploadRejectionMessages,
} from "@prism/shared";
import Uppy, { type Meta } from "@uppy/core";
import Tus from "@uppy/tus";
import { NETWORK_ERROR_MESSAGE } from "../../lib/api-client";
import { uploadEndpoint } from "./resume-store";
import type { UploadEngine, UploadEngineEvents, UploadFailure } from "./upload-manager";

/**
 * Upload engine on Uppy + tus (loaded on the first import). Each file goes
 * to `POST /api/uploads` with its target folder, modification date and, for
 * a file of a whole folder, relative path in the tus metadata (the server
 * creates the sub-folders), then in PATCH chunks. A cut connection is
 * retried by tus, then, if it lasts, by the engine until the network comes
 * back (US-12): each retry asks the server where it stopped (HEAD) and sends
 * only the rest. The Uppy id of a file is its `uploadKey`, so its tus
 * fingerprint (the upload URL kept in `localStorage`) is found again by
 * another tab.
 */

interface UploadMeta extends Meta {
  folderId: string;
  /** The file's `uploadKey`, which becomes its Uppy id (not sent to the server). */
  key: string;
  lastModified: string;
  /** Only for a file of a whole folder: `Japon/Kyoto/IMG_0001.jpg`. */
  relativePath?: string;
}

/**
 * Bytes per PATCH: under Cloudflare's 100 MB request limit (prod tunnel),
 * and what a retry re-sends at most.
 */
const CHUNK_SIZE = 50 * 1024 ** 2;
/** Files sent at the same time. */
const PARALLEL_UPLOADS = 3;
/** Waits before the engine retries a file that tus gave up on (the last one repeats). */
const STALLED_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/**
 * Failures worth retrying: no answer (network), a timeout, an offset or lock
 * conflict (another request still running), and a server or tunnel that is
 * down or restarting. A 500 is a bug, not a cut: retrying would loop.
 */
export function isTransientFailure(status: number | null): boolean {
  return status === null || status === 0 || [408, 409, 423, 429, 502, 503, 504].includes(status);
}

/** What a refused or failed upload tells the panel. */
export function describeFailure(status: number | null, body: string): UploadFailure {
  if (status === null || status === 0) return { short: "Échec", long: NETWORK_ERROR_MESSAGE };
  if (status === 415) return uploadRejectionMessages.unsupported_type;
  if (status === 413) return uploadRejectionMessages.too_large;
  if (status === 401)
    return { short: "Session expirée", long: "Reconnecte-toi puis importe à nouveau." };
  let message: string | undefined;
  try {
    message = apiErrorSchema.safeParse(JSON.parse(body)).data?.message;
  } catch {
    message = undefined;
  }
  if (status === 404) {
    return { short: "Introuvable", long: message ?? "Le dossier de destination est introuvable." };
  }
  return { short: "Échec", long: message ?? "L'envoi n'a pas abouti. Réessaie." };
}

export function createUppyEngine(events: UploadEngineEvents): UploadEngine {
  const uppy = new Uppy<UploadMeta, Record<string, never>>({
    autoProceed: true,
    allowMultipleUploadBatches: true,
    restrictions: { maxFileSize: MAX_UPLOAD_BYTES, allowedFileTypes: [...ACCEPTED_FILE_TYPES] },
    // The id is the file's `uploadKey` (folder, path or name, size, date):
    // the same file can go to two folders, and its tus fingerprint is the
    // same in every tab (resume, US-12). The same file twice in a folder
    // while it is being sent is refused.
    onBeforeFileAdded: (file, files) => {
      const id = file.meta.key;
      if (Object.hasOwn(files, id)) return false;
      return { ...file, id };
    },
  }).use(Tus, {
    // Absolute: tus resolves the upload URLs the server returns against it.
    endpoint: uploadEndpoint(),
    limit: PARALLEL_UPLOADS,
    chunkSize: CHUNK_SIZE,
    retryDelays: [0, 1000, 3000, 5000, 10000],
    // Another upload of the same file must not resume this finished one.
    removeFingerprintOnSuccess: true,
    // A resume (HEAD) that a down server or tunnel answers (5xx) must wait
    // like a cut connection: tus would otherwise start the file over in a
    // new upload and send every byte again.
    onAfterResponse: (req, res) =>
      req.getMethod() === "HEAD" && res.getStatus() >= 500
        ? Promise.reject(new Error(`Resume answered ${String(res.getStatus())}`))
        : Promise.resolve(),
    allowedMetaFields: ["name", "type", "folderId", "lastModified", "relativePath"],
  });

  // Files tus gave up on while the connection is lost, retried by the engine.
  const stalled = new Map<string, { attempt: number; timer: ReturnType<typeof setTimeout> }>();
  function retry(id: string) {
    const entry = stalled.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    if (!Object.hasOwn(uppy.getState().files, id)) {
      stalled.delete(id);
      return;
    }
    // Stays in `stalled` until it sends again, to count its attempts.
    void uppy.retryUpload(id).catch(() => undefined);
  }
  function scheduleRetry(id: string) {
    const attempt = (stalled.get(id)?.attempt ?? -1) + 1;
    const delay = STALLED_RETRY_DELAYS_MS[Math.min(attempt, STALLED_RETRY_DELAYS_MS.length - 1)];
    stalled.set(id, {
      attempt,
      timer: setTimeout(() => {
        retry(id);
      }, delay),
    });
  }
  // Back online: no need to wait for the next attempt.
  window.addEventListener("online", () => {
    for (const id of stalled.keys()) retry(id);
  });

  uppy.on("upload-progress", (file, progress) => {
    if (file && typeof progress.bytesUploaded === "number") {
      if (progress.bytesUploaded > 0) stalled.delete(file.id);
      events.onProgress(file.id, progress.bytesUploaded);
    }
  });
  uppy.on("upload-success", (file) => {
    if (!file) return;
    stalled.delete(file.id);
    events.onSuccess(file.id);
    // Removed once tus has let go of the upload (right after this event), so
    // that removing sends no DELETE; the same file can then be imported again.
    setTimeout(() => {
      if (Object.hasOwn(uppy.getState().files, file.id)) uppy.removeFile(file.id);
    }, 0);
  });
  uppy.on("upload-error", (file, _error, response) => {
    if (!file) return;
    const status = response?.status ?? null;
    if (isTransientFailure(status)) {
      // Kept in Uppy with its upload URL: the retry resumes where the server stopped.
      events.onStalled(file.id);
      scheduleRetry(file.id);
      return;
    }
    stalled.delete(file.id);
    const xhr: unknown = response?.body?.xhr;
    const body = xhr instanceof XMLHttpRequest ? xhr.responseText : "";
    events.onError(file.id, describeFailure(status, body));
    uppy.removeFile(file.id);
  });

  return {
    add(file, folderId, relativePath, key) {
      const meta: UploadMeta = { folderId, key, lastModified: String(file.lastModified) };
      if (relativePath) meta.relativePath = relativePath;
      return uppy.addFile({ name: file.name, type: file.type, data: file, source: "local", meta });
    },
    cancel(engineId) {
      clearTimeout(stalled.get(engineId)?.timer);
      stalled.delete(engineId);
      // Aborts the transfer and sends DELETE: the server drops the bytes.
      if (Object.hasOwn(uppy.getState().files, engineId)) uppy.removeFile(engineId);
    },
  };
}
