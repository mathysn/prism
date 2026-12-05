import { mediaJobSchema } from "@prism/shared";
import { UnrecoverableError } from "bullmq";
import { UnreadablePhotoError } from "../photos/errors";
import { OriginalMissingError } from "../storage/media-storage";
import {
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

/** Messages shown under a photo in error (French, as the UI). */
export const MEDIA_ERROR_MESSAGES = {
  unreadable:
    "Cette photo n'a pas pu être lue : le fichier est abîmé ou son format n'est pas pris en charge.",
  missing: "Le fichier d'origine est introuvable dans le stockage.",
  failed: "Le traitement de cette photo a échoué après plusieurs essais.",
} as const;

function messageFor(error: unknown): string {
  if (error instanceof UnreadablePhotoError) return MEDIA_ERROR_MESSAGES.unreadable;
  if (error instanceof OriginalMissingError) return MEDIA_ERROR_MESSAGES.missing;
  return MEDIA_ERROR_MESSAGES.failed;
}

/**
 * Handler of a `media` job. A failure is retried by BullMQ (3 attempts,
 * exponential backoff) and the media stays `processing` in between; at the
 * last attempt the media goes to `error` with a message. An unreadable file
 * fails at once: retrying would read the same bytes.
 */
export async function runMediaJob(deps: MediaJobDeps, job: MediaJobLike): Promise<MediaJobOutcome> {
  const payload = mediaJobSchema.safeParse(job.data);
  if (!payload.success) {
    throw new UnrecoverableError(`Invalid media job ${job.id ?? "?"}: ${payload.error.message}`);
  }
  const { mediaId } = payload.data;
  try {
    return await processMedia(deps, mediaId);
  } catch (error) {
    const unrecoverable = error instanceof UnreadablePhotoError;
    const lastAttempt = unrecoverable || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (lastAttempt) await markMediaFailed(deps.db, mediaId, messageFor(error));
    if (unrecoverable) throw new UnrecoverableError(error.message);
    throw error;
  }
}
