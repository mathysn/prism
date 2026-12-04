import { Hono } from "hono";
import { ApiError } from "../http/api-error";
import type { AppEnv } from "../http/app-env";
import type { UploadServer } from "./upload-server";

/**
 * tus routes, behind the session middleware: `POST /uploads` creates an
 * upload, `HEAD|PATCH|DELETE /uploads/:id` resume, send and cancel it. Hono
 * answers HEAD with the GET route, which is why GET is registered; a real GET
 * (download through the API) is refused: originals are read from S3 by
 * signed URL.
 */
export function uploadRoutes(uploads: UploadServer) {
  return new Hono<AppEnv>().on(
    ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    ["/", "/:id"],
    (c) => {
      if (c.req.method === "GET") throw ApiError.notFound("Cette route n'existe pas.");
      return uploads.handle(c.req.raw, c.var.user.id);
    },
  );
}
