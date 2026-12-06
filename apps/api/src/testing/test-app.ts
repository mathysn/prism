import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestDb } from "@prism/db/testing";
import {
  type MediaJob,
  type MediaProgress,
  type MediaType,
  authPaths,
  mediaQueueName,
} from "@prism/shared";
import { FileStore } from "@tus/file-store";
import { createApp } from "../app";
import { createAuth } from "../auth/auth";
import { type CreateUserInput, createUserAccount } from "../auth/create-user";
import { EventHub } from "../events/event-hub";
import { createS3MediaUrlSigner } from "../media/media-urls";

export const TEST_ORIGIN = "http://localhost:5173";
/** Lets a test pick the client IP; the real app reads the socket or the proxy header. */
export const TEST_IP_HEADER = "x-test-ip";
/** S3 settings of the signed URLs in tests: signing needs no server. */
export const TEST_S3_ENV = {
  S3_ENDPOINT: "http://minio:9000",
  S3_PUBLIC_ENDPOINT: "http://s3.localhost:9000",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY_ID: "test-key",
  S3_SECRET_ACCESS_KEY: "test-secret",
  S3_FORCE_PATH_STYLE: true,
  S3_BUCKET_DERIVED: "derived",
};
export const TEST_PASSWORD = "correct horse battery";

/**
 * The API on an in-memory database, with helpers to sign in. Uploads go to a
 * temporary folder (`uploadDir`, same keys as in S3, written by `datastore`) and the media jobs to
 * `jobs` instead of Redis; `failNextEnqueue` simulates Redis being down.
 * `progress` stands for the progress the running jobs reported; `hub` is
 * the event hub of the `GET /events` streams (heartbeat of 50 ms).
 */
export async function createTestApp() {
  const { db, client } = await createTestDb();
  const uploadDir = await mkdtemp(join(tmpdir(), "prism-uploads-"));
  const jobs: (MediaJob & { queue: string })[] = [];
  const queue = { failNext: false };
  const progress = new Map<string, MediaProgress>();
  const hub = new EventHub();
  const enqueueMediaJob = (job: MediaJob, type: MediaType) => {
    if (queue.failNext) {
      queue.failNext = false;
      return Promise.reject(new Error("Redis is down"));
    }
    jobs.push({ ...job, queue: mediaQueueName(type) });
    return Promise.resolve();
  };
  const datastore = new FileStore({ directory: uploadDir });
  const auth = createAuth({ db, secret: "test-secret-".padEnd(40, "x"), publicUrl: TEST_ORIGIN });
  const app = createApp({
    db,
    auth,
    getClientIp: (c) => c.req.header(TEST_IP_HEADER) ?? "203.0.113.1",
    uploads: { datastore, enqueueMediaJob },
    hub,
    mediaJobs: {
      requeue: enqueueMediaJob,
      progressOf: (media) =>
        Promise.resolve(
          new Map(
            media.flatMap(({ id }) => {
              const found = progress.get(id);
              return found ? [[id, found] as const] : [];
            }),
          ),
        ),
    },
    mediaUrls: createS3MediaUrlSigner(TEST_S3_ENV),
    eventsHeartbeatMs: 50,
  });

  function signIn(email: string, password: string, ip?: string) {
    return app.request(authPaths.signIn, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: TEST_ORIGIN,
        ...(ip ? { [TEST_IP_HEADER]: ip } : {}),
      },
      body: JSON.stringify({ email, password }),
    });
  }

  /** Creates an account and returns its id with a session cookie (`name=value`). */
  async function createSignedInUser(input: Omit<CreateUserInput, "password">, ip?: string) {
    const user = await createUserAccount(db, { ...input, password: TEST_PASSWORD });
    const response = await signIn(user.email, TEST_PASSWORD, ip);
    if (response.status !== 200) throw new Error(`Sign-in failed: ${response.status}`);
    return { user, cookie: sessionCookie(response) };
  }

  return {
    db,
    client,
    auth,
    app,
    signIn,
    createSignedInUser,
    uploadDir,
    datastore,
    jobs,
    progress,
    hub,
    failNextEnqueue: () => {
      queue.failNext = true;
    },
  };
}

/** `name=value` of the session cookie set by a response. */
export function sessionCookie(response: Response): string {
  const header = response.headers
    .getSetCookie()
    .find((cookie) => cookie.includes("session_token="));
  const pair = header?.split(";")[0];
  if (!pair) throw new Error("No session cookie in the response");
  return pair;
}
