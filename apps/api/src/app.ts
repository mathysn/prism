import type { Db } from "@prism/db";
import {
  APP_NAME,
  AUTH_BASE_PATH,
  type AuthError,
  EVENTS_PATH,
  type HealthResponse,
  type MeResponse,
  RATE_LIMIT_REMAINING_HEADER,
  SIGN_IN_MAX_ATTEMPTS,
  SIGN_IN_WINDOW_SECONDS,
  UPLOADS_PATH,
  authPaths,
} from "@prism/shared";
import { Hono } from "hono";
import { type Auth, CLIENT_IP_HEADER } from "./auth/auth";
import type { ClientIpResolver } from "./auth/client-ip";
import { SlidingWindowLimiter } from "./auth/sign-in-limiter";
import type { EventHub } from "./events/event-hub";
import { eventRoutes } from "./events/event-routes";
import { folderRoutes } from "./folders/folder-routes";
import { ApiError } from "./http/api-error";
import type { AppEnv } from "./http/app-env";
import { mediaDetailRoutes } from "./media/media-detail-routes";
import { mediaRoutes } from "./media/media-routes";
import type { MediaUrlSigner } from "./media/media-urls";
import { processingRoutes } from "./media/processing-routes";
import type { MediaJobs } from "./uploads/media-queue";
import { type UploadServerDeps, createUploadServer } from "./uploads/upload-server";
import { uploadRoutes } from "./uploads/upload-routes";

export interface AppDeps {
  db: Db;
  auth: Auth;
  getClientIp: ClientIpResolver;
  signInLimiter?: SlidingWindowLimiter;
  /** Storage and queue of the uploads (S3 and BullMQ in the app). */
  uploads: Omit<UploadServerDeps, "db">;
  /** Open `GET /events` streams; the queue events relay publishes into it. */
  hub: EventHub;
  /** Queues of the media jobs, for « Relancer » and the progress of running jobs. */
  mediaJobs: MediaJobs;
  /** Signed URLs of the media files, read by the browser straight from S3. */
  mediaUrls: MediaUrlSigner;
  /** Heartbeat of the event streams (tests shorten it). */
  eventsHeartbeatMs?: number;
}

export type { AppEnv } from "./http/app-env";

/** Key shared by every client whose IP could not be resolved. */
const UNKNOWN_IP = "unknown";

export function createApp({
  db,
  auth,
  getClientIp,
  uploads,
  hub,
  mediaJobs,
  mediaUrls,
  eventsHeartbeatMs,
  signInLimiter = new SlidingWindowLimiter({
    max: SIGN_IN_MAX_ATTEMPTS,
    windowS: SIGN_IN_WINDOW_SECONDS,
  }),
}: AppDeps) {
  const app = new Hono<AppEnv>();

  app.onError((error, c) => {
    if (error instanceof ApiError) return c.json(error.body, error.status);
    console.error("[api]", error);
    return c.json(
      new ApiError(500, "internal", "Une erreur inattendue est survenue. Réessaie.").body,
      500,
    );
  });

  app.notFound((c) => c.json(ApiError.notFound("Cette route n'existe pas.").body, 404));

  // --- Public routes ---------------------------------------------------------

  app.get("/health", (c) =>
    c.json({ status: "ok", service: `${APP_NAME} api` } satisfies HealthResponse),
  );

  // Better Auth: sign-in, sign-out, get-session. Sign-up is disabled.
  app.on(["GET", "POST"], `${AUTH_BASE_PATH}/*`, async (c) => {
    const ip = getClientIp(c);
    const headers = new Headers(c.req.raw.headers);
    headers.delete(CLIENT_IP_HEADER);
    if (ip) headers.set(CLIENT_IP_HEADER, ip);

    let remaining: number | undefined;
    if (c.req.method === "POST" && c.req.path === authPaths.signIn) {
      const decision = signInLimiter.hit(ip ?? UNKNOWN_IP);
      if (!decision.allowed) {
        const body: AuthError = {
          code: "TOO_MANY_ATTEMPTS",
          message: "Trop de tentatives de connexion. Réessaie dans une minute.",
        };
        return c.json(body, 429, {
          "Retry-After": String(decision.retryAfterS),
          [RATE_LIMIT_REMAINING_HEADER]: "0",
        });
      }
      remaining = decision.remaining;
    }

    const response = await auth.handler(new Request(c.req.raw, { headers }));
    if (remaining === undefined) return response;
    const withRemaining = new Response(response.body, response);
    withRemaining.headers.set(RATE_LIMIT_REMAINING_HEADER, String(remaining));
    return withRemaining;
  });

  // --- Everything below requires a session -----------------------------------

  app.use("*", async (c, next) => {
    const { headers, response: session } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (!session) throw ApiError.unauthorized();
    c.set("db", db);
    c.set("user", { id: session.user.id, name: session.user.name, email: session.user.email });
    await next();
    // Sliding expiration: forward the refreshed cookie when Better Auth renews it.
    for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
  });

  app.get("/me", (c) => c.json({ user: c.var.user } satisfies MeResponse));
  app.route("/folders", folderRoutes);
  app.route("/folders", mediaRoutes({ urls: mediaUrls }));
  app.route(UPLOADS_PATH, uploadRoutes(createUploadServer({ db, ...uploads })));
  app.route("/media", processingRoutes({ hub, jobs: mediaJobs }));
  // After `/media/processing`: `/:id` would take it.
  app.route("/media", mediaDetailRoutes({ urls: mediaUrls }));
  app.route(
    EVENTS_PATH,
    eventRoutes({
      hub,
      heartbeatMs: eventsHeartbeatMs,
      isSessionValid: async (headers) => (await auth.api.getSession({ headers })) !== null,
    }),
  );

  return app;
}

export type App = ReturnType<typeof createApp>;
