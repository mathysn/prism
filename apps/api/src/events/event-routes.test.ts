import { EVENTS_PATH, type ServerEvent, serverEventSchema } from "@prism/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "../testing/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { id: string; cookie: string };
const readers: ReadableStreamDefaultReader<Uint8Array>[] = [];

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { id: user.id, cookie };
});

afterEach(async () => {
  await Promise.all(readers.splice(0).map((reader) => reader.cancel()));
});

const folderId = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
function statusEvent(mediaId: string): ServerEvent {
  return { type: "media.status", mediaId, folderId, status: "ready", error: null };
}

/** Opens the stream and reads it as SSE text. */
async function open(cookie: string | null = alice.cookie) {
  const response = await t.app.request(EVENTS_PATH, {
    headers: cookie ? { Cookie: cookie } : {},
  });
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader();
  if (reader) readers.push(reader);
  const decoder = new TextDecoder();
  let buffer = "";
  /** Reads until `predicate` holds on everything received so far. */
  async function readUntil(predicate: (text: string) => boolean) {
    if (!reader) throw new Error("No body");
    while (!predicate(buffer)) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    return buffer;
  }
  return { response, reader, readUntil };
}

/** The events of an SSE text, parsed with the shared schema. */
function eventsOf(text: string): ServerEvent[] {
  return text
    .split("\n\n")
    .filter((block) => block.includes("data: "))
    .map((block) => {
      const data = block
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice("data: ".length))
        .join("\n");
      const event = serverEventSchema.parse(JSON.parse(data));
      expect(block).toContain(`event: ${event.type}`);
      return event;
    });
}

describe("GET /events", () => {
  it("requires a session", async () => {
    const { response } = await open(null);
    expect(response.status).toBe(401);
  });

  it("streams the user's events as SSE, with a reconnection delay", async () => {
    const stream = await open();
    expect(stream.response.status).toBe(200);
    expect(stream.response.headers.get("content-type")).toBe("text/event-stream");
    expect(stream.response.headers.get("cache-control")).toBe("no-cache");
    const hello = await stream.readUntil((text) => text.includes("\n\n"));
    expect(hello).toMatch(/^retry: \d+\n/);

    const mediaId = crypto.randomUUID();
    t.hub.publish(alice.id, statusEvent(mediaId));
    t.hub.publish(alice.id, {
      type: "media.progress",
      mediaId,
      folderId,
      percent: 62,
      current: "hls_720p",
      playable: false,
    });
    const text = await stream.readUntil((received) => eventsOf(received).length >= 2);
    expect(eventsOf(text)).toEqual([
      statusEvent(mediaId),
      {
        type: "media.progress",
        mediaId,
        folderId,
        percent: 62,
        current: "hls_720p",
        playable: false,
      },
    ]);
  });

  it("never sends another user's events", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const aliceStream = await open();
    const bobStream = await open(bob.cookie);
    await Promise.all([
      aliceStream.readUntil((text) => text.includes("\n\n")),
      bobStream.readUntil((text) => text.includes("\n\n")),
    ]);
    const forBob = crypto.randomUUID();
    const forAlice = crypto.randomUUID();
    t.hub.publish(bob.user.id, statusEvent(forBob));
    t.hub.publish(alice.id, statusEvent(forAlice));
    const aliceText = await aliceStream.readUntil((text) => eventsOf(text).length >= 1);
    const bobText = await bobStream.readUntil((text) => eventsOf(text).length >= 1);
    expect(eventsOf(aliceText).map((event) => event.mediaId)).toEqual([forAlice]);
    expect(eventsOf(bobText).map((event) => event.mediaId)).toEqual([forBob]);
  });

  it("sends a heartbeat and ends the stream when the session does", async () => {
    const stream = await open();
    await stream.readUntil((text) => text.includes(": ping"));
    await t.auth.api.signOut({ headers: new Headers({ Cookie: alice.cookie }) });
    const { reader } = stream;
    if (!reader) throw new Error("No body");
    let done = false;
    while (!done) ({ done } = await reader.read());
    expect(t.hub.size).toBe(0);
  });

  it("unsubscribes when the client goes away, and ends when the hub closes", async () => {
    const first = await open();
    await first.readUntil((text) => text.includes("\n\n"));
    expect(t.hub.size).toBe(1);
    await first.reader?.cancel();
    await expect.poll(() => t.hub.size).toBe(0);

    const second = await open();
    await second.readUntil((text) => text.includes("\n\n"));
    t.hub.close();
    let done = false;
    while (!done) ({ done } = (await second.reader?.read()) ?? { done: true });
    expect(t.hub.size).toBe(0);
  });
});
