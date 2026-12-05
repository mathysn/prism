import { media } from "@prism/db";
import { type MediaType, mediaJobSchema } from "@prism/shared";
import { UnrecoverableError } from "bullmq";
import { eq } from "drizzle-orm";
import { UnreadablePhotoError } from "../photos/errors";
import { OriginalMissingError } from "../storage/media-storage";
import { UnreadableVideoError } from "../videos/errors";
import {
  type MediaJobContext,
  type MediaJobDeps,
  type MediaJobOutcome,
  markMediaFailed,
  processMedia,
} from "./process-media";

/** The fields of a BullMQ job this handler reads. */
export interface MediaJobLike {
  id?: string | undefined;
  data: unknown;
  /** Attempts already failed before this one. */
  attemptsMade: number;
  opts: { attempts?: number | undefined };
}

/** Messages shown under a media in error (French, as the UI). */
export const MEDIA_ERROR_MESSAGES = {
  unreadable:
    "Cette photo n'a pas pu être lue : le fichier est abîmé ou son format n'est pas pris en charge.",
  unreadableVideo:
    "Cette vidéo n'a pas pu être lue : le fichier est abîmé ou son format n'est pas pris en charge.",
  missing: "Le fichier d'origine est introuvable dans le stockage.",
  failed: "Le traitement de cette photo a échoué après plusieurs essais.",
  failedVideo: "La conversion de cette vidéo a échoué après plusieurs essais.",
} as const;

function messageFor(error: unknown, type: MediaType): string {
  if (error instanceof UnreadablePhotoError) return MEDIA_ERROR_MESSAGES.unreadable;
  if (error instanceof UnreadableVideoError) return MEDIA_ERROR_MESSAGES.unreadableVideo;
  if (error instanceof OriginalMissingError) return MEDIA_ERROR_MESSAGES.missing;
  return type === "video" ? MEDIA_ERROR_MESSAGES.failedVideo : MEDIA_ERROR_MESSAGES.failed;
}

function isUnreadable(error: unknown): error is UnreadablePhotoError | UnreadableVideoError {
  return error instanceof UnreadablePhotoError || error instanceof UnreadableVideoError;
}

/**
 * Handler of a `media` or `video` job. A failure is retried by BullMQ (3
 * attempts, exponential backoff) and the media stays `processing` in between;
 * at the last attempt the media goes to `error` with a message. An unreadable
 * file fails at once: retrying would read the same bytes. A run stopped by
 * `context.signal` (shutdown) marks nothing: the worker puts the job back.
 */
export async function runMediaJob(
  deps: MediaJobDeps,
  job: MediaJobLike,
  context: MediaJobContext = {},
): Promise<MediaJobOutcome> {
  const payload = mediaJobSchema.safeParse(job.data);
  if (!payload.success) {
    throw new UnrecoverableError(`Invalid media job ${job.id ?? "?"}: ${payload.error.message}`);
  }
  const { mediaId } = payload.data;
  try {
    return await processMedia(deps, mediaId, context);
  } catch (error) {
    if (context.signal?.aborted) throw error;
    const unrecoverable = isUnreadable(error);
    const lastAttempt = unrecoverable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (lastAttempt) {
      const [row] = await deps.db
        .select({ type: media.type })
        .from(media)
        .where(eq(media.id, mediaId));
      if (row) await markMediaFailed(deps.db, mediaId, messageFor(error, row.type));
    }
    if (unrecoverable) throw new UnrecoverableError(error.message);
    throw error;
  }
}
