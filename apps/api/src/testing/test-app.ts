import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestDb } from "@prism/db/testing";
import { type MediaJob, authPaths, mediaQueueName } from "@prism/shared";
import { FileStore } from "@tus/file-store";
import { createApp } from "../app";
import { createAuth } from "../auth/auth";
import { type CreateUserInput, createUserAccount } from "../auth/create-user";

export const TEST_ORIGIN = "http://localhost:5173";
/** Lets a test pick the client IP; the real app reads the socket or the proxy header. */
export const TEST_IP_HEADER = "x-test-ip";
export const TEST_PASSWORD = "correct horse battery";

/**
 * The API on an in-memory database, with helpers to sign in. Uploads go to a
 * temporary folder (`uploadDir`, same keys as in S3, written by `datastore`) and the media jobs to
 * `jobs` instead of Redis; `failNextEnqueue` simulates Redis being down.
 */
export async function createTestApp() {
  const { db, client } = await createTestDb();
  const uploadDir = await mkdtemp(join(tmpdir(), "prism-uploads-"));
  const jobs: (MediaJob & { queue: string })[] = [];
  const queue = { failNext: false };
  const datastore = new FileStore({ directory: uploadDir });
  const auth = createAuth({ db, secret: "test-secret-".padEnd(40, "x"), publicUrl: TEST_ORIGIN });
  const app = createApp({
    db,
    auth,
    getClientIp: (c) => c.req.header(TEST_IP_HEADER) ?? "203.0.113.1",
    uploads: {
      datastore,
      enqueueMediaJob: (job, type) => {
        if (queue.failNext) {
          queue.failNext = false;
          return Promise.reject(new Error("Redis is down"));
        }
        jobs.push({ ...job, queue: mediaQueueName(type) });
        return Promise.resolve();
      },
    },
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
