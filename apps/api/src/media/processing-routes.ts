import type { Media as MediaDto, ProcessingItem, ProcessingSummary } from "@prism/shared";
import { Hono } from "hono";
import { toMediaDto } from "../db/media";
import { type ProcessingRow, listProcessing, markMediaForRetry } from "../db/processing";
import type { EventHub } from "../events/event-hub";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import { requireOwnedMedia } from "../http/owned";
import type { MediaJobs } from "../uploads/media-queue";

export interface ProcessingRoutesDeps {
  hub: EventHub;
  jobs: MediaJobs;
}

function toItem(row: ProcessingRow, progress: ProcessingItem["progress"]): ProcessingItem {
  return { ...row, createdAt: row.createdAt.toISOString(), progress };
}

/**
 * Processing routes (US-15), mounted on `/media` behind the session
 * middleware: the « Traitements » panel and « Relancer ».
 */
export function processingRoutes({ hub, jobs }: ProcessingRoutesDeps) {
  return (
    new Hono<AppEnv>()
      /**
       * The user's media not ready yet: counts, running and waiting ones (with
       * the progress their job reported, for a page opened mid-way), failed
       * ones. Without Redis the progress is left out.
       */
      .get("/processing", async (c) => {
        const { db, user } = c.var;
        const rows = await listProcessing(db, user.id);
        const running = rows.active.filter((row) => row.status === "processing");
        const progress = await jobs.progressOf(running).catch((error: unknown) => {
          console.error("[api] progress of the running jobs not read:", error);
          return new Map<string, NonNullable<ProcessingItem["progress"]>>();
        });
        return c.json({
          pendingCount: rows.pendingCount,
          processingCount: rows.processingCount,
          errorCount: rows.errorCount,
          active: rows.active.map((row) => toItem(row, progress.get(row.id) ?? null)),
          errors: rows.errors.map((row) => toItem(row, null)),
        } satisfies ProcessingSummary);
      })
      /**
       * « Relancer »: a media in `error` goes back to `pending` and to its
       * queue, with 3 new attempts. 404 for a media that is not the user's,
       * 409 for one that is not in error (already relaunched, or ready). If
       * Redis is down the media stays `pending` and the worker's sweep queues
       * it within 5 minutes.
       */
      .post("/:id/retry", async (c) => {
        const { db, user } = c.var;
        const owned = await requireOwnedMedia(db, user.id, c.req.param("id"));
        const row = await markMediaForRetry(db, user.id, owned.id);
        if (!row) throw ApiError.conflict("Ce média n'est pas en échec : rien à relancer.");
        try {
          await jobs.requeue({ mediaId: row.id }, row.type);
        } catch (error) {
          console.error(`[api] media ${row.id} not queued again, left to the sweep:`, error);
        }
        hub.publish(user.id, {
          type: "media.status",
          mediaId: row.id,
          folderId: row.folderId,
          status: "pending",
          error: null,
        });
        return c.json(toMediaDto(row) satisfies MediaDto);
      })
  );
}
