import { EVENTS_HEARTBEAT_MS, EVENTS_RETRY_MS, type ServerEvent } from "@prism/shared";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { AppEnv } from "../http/app-env";
import type { EventHub } from "./event-hub";

export interface EventRoutesDeps {
  hub: EventHub;
  /** Whether the session behind these request headers is still valid (signed out, expired). */
  isSessionValid: (headers: Headers) => Promise<boolean>;
  /** Comment sent to keep the connection open, and session check. */
  heartbeatMs?: number;
}

/** Resolves after `ms`, or as soon as `signal` aborts. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/**
 * `GET /events`: Server-Sent Events of the signed-in user, mounted behind the
 * session middleware. Each message has `event` set to the event's `type` and
 * the event as JSON in `data`. No replay: a client that reconnects reloads
 * what it shows. The stream ends when the session does (checked at every
 * heartbeat), and the browser reconnects after `EVENTS_RETRY_MS`.
 */
export function eventRoutes({
  hub,
  isSessionValid,
  heartbeatMs = EVENTS_HEARTBEAT_MS,
}: EventRoutesDeps) {
  return new Hono<AppEnv>().get("/", (c) => {
    const userId = c.var.user.id;
    const headers = c.req.raw.headers;
    // Proxies (nginx, Cloudflare) must pass each event through at once.
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const stop = new AbortController();
      let writing = Promise.resolve();
      const send = (event: ServerEvent) => {
        writing = writing.then(() =>
          stream.writeSSE({ event: event.type, data: JSON.stringify(event) }),
        );
      };
      const unsubscribe = hub.subscribe(userId, send);
      const end = () => {
        stop.abort();
      };
      stream.onAbort(end);
      if (hub.closed.aborted) end();
      hub.closed.addEventListener("abort", end);
      const stopped = () => stop.signal.aborted;
      try {
        // The first bytes flush the headers: the browser's EventSource opens now.
        await stream.write(`retry: ${String(EVENTS_RETRY_MS)}\n: connected\n\n`);
        while (!stopped()) {
          await pause(heartbeatMs, stop.signal);
          if (stopped()) break;
          if (!(await isSessionValid(headers))) break;
          writing = writing.then(() => stream.write(": ping\n\n").then(() => undefined));
          await writing;
        }
      } finally {
        hub.closed.removeEventListener("abort", end);
        unsubscribe();
        await writing;
      }
    });
  });
}
