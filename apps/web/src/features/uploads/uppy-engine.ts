import {
  ACCEPTED_FILE_TYPES,
  MAX_UPLOAD_BYTES,
  UPLOADS_PATH,
  apiErrorSchema,
  uploadRejectionMessages,
} from "@prism/shared";
import Uppy, { type Meta } from "@uppy/core";
import Tus from "@uppy/tus";
import { NETWORK_ERROR_MESSAGE, apiUrl } from "../../lib/api-client";
import type { UploadEngine, UploadEngineEvents, UploadFailure } from "./upload-manager";

/**
 * Upload engine on Uppy + tus (loaded on the first import). Each file goes
 * to `POST /api/uploads` with its target folder, modification date and, for
 * a file of a whole folder, relative path in the tus metadata (the server
 * creates the sub-folders), then in PATCH chunks; tus retries a cut connection.
 */

interface UploadMeta extends Meta {
  folderId: string;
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
    // Uppy's id names the file (name, type, size, date, relative path); adding the folder
    // lets the same file go to two folders, and keeps the tus fingerprint
    // (resume, US-12) per folder. The same file twice in a folder while it
    // is being sent is refused.
    onBeforeFileAdded: (file, files) => {
      const id = `${file.id}-${file.meta.folderId}`;
      if (Object.hasOwn(files, id)) return false;
      return { ...file, id };
    },
  }).use(Tus, {
    // Absolute: tus resolves the upload URLs the server returns against it.
    endpoint: new URL(apiUrl(UPLOADS_PATH), window.location.origin).href,
    limit: PARALLEL_UPLOADS,
    chunkSize: CHUNK_SIZE,
    retryDelays: [0, 1000, 3000, 5000, 10000],
    // Another upload of the same file must not resume this finished one.
    removeFingerprintOnSuccess: true,
    allowedMetaFields: ["name", "type", "folderId", "lastModified", "relativePath"],
  });

  uppy.on("upload-progress", (file, progress) => {
    if (file && typeof progress.bytesUploaded === "number") {
      events.onProgress(file.id, progress.bytesUploaded);
    }
  });
  uppy.on("upload-success", (file) => {
    if (!file) return;
    events.onSuccess(file.id);
    // Removed once tus has let go of the upload (right after this event), so
    // that removing sends no DELETE; the same file can then be imported again.
    setTimeout(() => {
      if (Object.hasOwn(uppy.getState().files, file.id)) uppy.removeFile(file.id);
    }, 0);
  });
  uppy.on("upload-error", (file, _error, response) => {
    if (!file) return;
    const xhr: unknown = response?.body?.xhr;
    const body = xhr instanceof XMLHttpRequest ? xhr.responseText : "";
    events.onError(file.id, describeFailure(response?.status ?? null, body));
    uppy.removeFile(file.id);
  });

  return {
    add(file, folderId, relativePath) {
      const meta: UploadMeta = { folderId, lastModified: String(file.lastModified) };
      if (relativePath) meta.relativePath = relativePath;
      return uppy.addFile({ name: file.name, type: file.type, data: file, source: "local", meta });
    },
    cancel(engineId) {
      // Aborts the transfer and sends DELETE: the server drops the bytes.
      if (Object.hasOwn(uppy.getState().files, engineId)) uppy.removeFile(engineId);
    },
  };
}
