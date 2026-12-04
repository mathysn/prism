import {
  MAX_UPLOAD_BYTES,
  UPLOADS_PATH,
  type UploadRejection,
  checkUpload,
  mediaTypeOf,
  resolveAcceptedMime,
  uploadMetadataSchema,
  uploadRejectionMessages,
} from "@prism/shared";
import { EVENTS, Server } from "@tus/server";
import type { DataStore, Upload } from "@tus/utils";
import type { Db } from "../db/client";
import { ensureFolderPath } from "../db/folders";
import { createUploadedMedia } from "../db/media";
import {
  createUploadSession,
  findUploadSession,
  setUploadSessionStatus,
} from "../db/upload-sessions";
import { ApiError } from "../http/api-error";
import { requireOwnedFolder } from "../http/owned";
import type { EnqueueMediaJob } from "./media-queue";
import { decodeUploadId, encodeUploadId, originalKey, parseOriginalKey } from "./upload-key";

/**
 * How tus hooks refuse a request: tus sends `status_code` and `body` to the
 * client. The body is the API's `{ error, message }`.
 */
class TusRefusal extends Error {
  readonly status_code: number;
  readonly body: string;

  constructor(error: ApiError) {
    super(error.message);
    this.name = "TusRefusal";
    this.status_code = error.status;
    this.body = JSON.stringify(error.body);
  }
}

function toTusError(error: ApiError): TusRefusal {
  return new TusRefusal(error);
}

const UPLOAD_NOT_FOUND = "Cet envoi est introuvable.";

const rejectionStatus = {
  unsupported_type: new ApiError(415, "unsupported_media_type", ""),
  too_large: new ApiError(413, "payload_too_large", ""),
  empty: new ApiError(400, "bad_request", ""),
} as const satisfies Record<UploadRejection, ApiError>;

function rejection(reason: UploadRejection): ApiError {
  const { status, code } = rejectionStatus[reason];
  return new ApiError(status, code, uploadRejectionMessages[reason].long);
}

/** Runs a tus hook, turning `ApiError`s into tus refusals with the API's `{ error, message }` body. */
async function asTusHook<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) throw toTusError(error);
    throw error;
  }
}

/** The media's date until the worker reads the EXIF: the file's modification date, if plausible. */
function provisionalTakenAt(lastModified: number | undefined, now = new Date()): Date {
  if (lastModified === undefined || lastModified <= 0 || lastModified > now.getTime()) return now;
  return new Date(lastModified);
}

export interface UploadServerDeps {
  db: Db;
  /** Where the bytes go: S3 in the app, a local folder in tests. */
  datastore: DataStore;
  enqueueMediaJob: EnqueueMediaJob;
}

/**
 * tus server of `/uploads` (resumable uploads, F3). Each file is checked when
 * its upload is created (format, size, target folder of the user), its
 * sub-folders created for a file of a whole folder (`relativePath`), written by
 * the data store under `{ownerId}/{mediaId}/{name}`, and becomes a `pending`
 * media with a worker job when its last byte arrives. Every request on an
 * existing upload must come from its owner (404 otherwise).
 */
export function createUploadServer({ db, datastore, enqueueMediaJob }: UploadServerDeps) {
  // The signed-in user of each request, set by `handle` before tus sees it.
  const owners = new WeakMap<Request, string>();
  function ownerOf(req: Request): string {
    const ownerId = owners.get(req);
    if (ownerId === undefined) throw toTusError(ApiError.unauthorized());
    return ownerId;
  }

  async function finishUpload(req: Request, upload: Upload): Promise<void> {
    const ownerId = ownerOf(req);
    const session = await findUploadSession(db, ownerId, upload.id);
    const key = parseOriginalKey(upload.id);
    const metadata = uploadMetadataSchema.safeParse(upload.metadata);
    if (!session || !key || !metadata.success || upload.size === undefined) {
      throw ApiError.notFound(UPLOAD_NOT_FOUND);
    }
    const { filename, filetype, lastModified } = metadata.data;
    const mime = resolveAcceptedMime(filename, filetype);
    if (!mime) throw rejection("unsupported_type");

    const created = await createUploadedMedia(db, {
      id: key.mediaId,
      ownerId,
      folderId: session.folderId,
      type: mediaTypeOf(mime),
      filename,
      sizeBytes: upload.size,
      mime,
      takenAt: provisionalTakenAt(lastModified),
    });
    await setUploadSessionStatus(db, upload.id, "completed");
    try {
      await enqueueMediaJob({ mediaId: created.id });
    } catch (error) {
      // The media stays `pending`; the worker picks up pending media without a job (US-13).
      console.error(`[api] media ${created.id} not queued:`, error);
    }
  }

  const server = new Server({
    path: UPLOADS_PATH,
    datastore,
    maxSize: MAX_UPLOAD_BYTES,
    // A finished upload is a media: a late cancel must never delete its original.
    disableTerminationForFinishedUploads: true,
    // Relative to the request URL, so it works behind the /api prefix of the web app.
    generateUrl: (_req, { id }) => `${UPLOADS_PATH.slice(1)}/${encodeUploadId(id)}`,
    getFileIdFromRequest: (_req, lastPath) =>
      lastPath === undefined ? undefined : decodeUploadId(lastPath),
    namingFunction: (req, metadata) =>
      originalKey({
        ownerId: ownerOf(req),
        mediaId: crypto.randomUUID(),
        name: metadata?.filename ?? "",
      }),

    onIncomingRequest: (req, id) =>
      asTusHook(async () => {
        const ownerId = ownerOf(req);
        if (req.method === "POST") return;
        if (!(await findUploadSession(db, ownerId, id))) {
          throw ApiError.notFound(UPLOAD_NOT_FOUND);
        }
      }),

    onUploadCreate: (req, upload) =>
      asTusHook(async () => {
        const ownerId = ownerOf(req);
        if (upload.size === undefined) {
          throw ApiError.badRequest(
            "La taille du fichier doit être connue dès le début de l'envoi.",
          );
        }
        const parsed = uploadMetadataSchema.safeParse(upload.metadata ?? {});
        if (!parsed.success) {
          throw ApiError.badRequest(parsed.error.issues[0]?.message ?? "La requête est invalide.");
        }
        const { folderId, filename, filetype, directories } = parsed.data;
        const refused = checkUpload({ name: filename, type: filetype, size: upload.size });
        if (refused) throw rejection(refused);
        await requireOwnedFolder(db, ownerId, folderId);
        // A file of a whole folder (US-11): its sub-folders exist from now
        // on, and the session points at the deepest one.
        const target = await ensureFolderPath(db, {
          ownerId,
          parentId: folderId,
          names: directories,
        });
        await createUploadSession(db, {
          tusId: upload.id,
          ownerId,
          folderId: target.id,
          relativePath: directories.length > 0 ? [...directories, filename].join("/") : null,
        });
        return {};
      }),

    onUploadFinish: (req, upload) =>
      asTusHook(async () => {
        await finishUpload(req, upload);
        return {};
      }),

    onResponseError: (_req, error) => {
      if (error instanceof TusRefusal) return undefined;
      if (error instanceof Error) {
        console.error("[api] upload:", error);
        return toTusError(
          new ApiError(500, "internal", "L'envoi a échoué côté serveur. Réessaie."),
        );
      }
      // tus' own refusal of a file over the limit, in the API's words.
      if (error.status_code === 413 && !error.body.startsWith("{")) {
        return toTusError(rejection("too_large"));
      }
      return undefined;
    },
  });

  server.on(EVENTS.POST_TERMINATE, (_req, _res, id) => {
    // Cancelled by the user: the data store has dropped the bytes.
    setUploadSessionStatus(db, id, "failed").catch((error: unknown) => {
      console.error(`[api] upload ${id} not marked as cancelled:`, error);
    });
  });

  return {
    /** Serves a tus request of the signed-in `ownerId`. */
    handle(req: Request, ownerId: string): Promise<Response> {
      owners.set(req, ownerId);
      return server.handleWeb(req);
    },
  };
}

export type UploadServer = ReturnType<typeof createUploadServer>;
