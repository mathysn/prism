import type { ServerEvent } from "@prism/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerEvents } from "./server-events";

/** Stand-in for the browser's EventSource, driven by the test. */
class FakeSource {
  readyState = 0;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly listeners = new Map<string, (message: { data: string }) => void>();

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: (message: { data: string }) => void) {
    this.listeners.set(type, listener);
  }

  close() {
    this.closed = true;
    this.readyState = 2;
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  /** The browser lost the stream: CONNECTING retries by itself, CLOSED gave up. */
  fail(readyState: 0 | 2) {
    this.readyState = readyState;
    this.onerror?.();
  }

  emit(type: string, data: string) {
    this.listeners.get(type)?.({ data });
  }
}

const mediaId = "8c3b1d2e-4f5a-4b6c-9d7e-0f1a2b3c4d5e";
const folderId = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const ready: ServerEvent = {
  type: "media.status",
  mediaId,
  folderId,
  status: "ready",
  error: null,
};

let sources: FakeSource[];
let received: ServerEvent[];
let reconnects: number;
let online: (() => void) | null;
let client: ServerEvents;

beforeEach(() => {
  vi.useFakeTimers();
  sources = [];
  received = [];
  reconnects = 0;
  online = null;
  client = new ServerEvents({
    onEvent: (event) => received.push(event),
    onReconnect: () => {
      reconnects += 1;
    },
    createSource: (url) => {
      const source = new FakeSource(url);
      sources.push(source);
      return source as unknown as EventSource;
    },
    onOnline: (listener) => {
      online = listener;
      return () => {
        online = null;
      };
    },
  });
  client.start();
});

afterEach(() => {
  client.stop();
  vi.useRealTimers();
});

const last = () => {
  const source = sources.at(-1);
  if (!source) throw new Error("No source");
  return source;
};

describe("ServerEvents", () => {
  it("opens the API's stream and hands over the events that match the contract", () => {
    expect(sources.map((source) => source.url)).toEqual(["/api/events"]);
    last().open();
    last().emit("media.status", JSON.stringify(ready));
    last().emit("media.status", "not json");
    last().emit("media.status", JSON.stringify({ ...ready, status: "done" }));
    expect(received).toEqual([ready]);
    expect(reconnects).toBe(0);
  });

  it("lets the browser retry a cut stream, and asks for a reload when it is back", () => {
    last().open();
    last().fail(0);
    last().open();
    expect(sources).toHaveLength(1);
    expect(reconnects).toBe(1);
  });

  it("reopens a stream the browser gave up on, waiting longer each time", () => {
    last().open();
    last().fail(2);
    expect(sources).toHaveLength(1);
    vi.advanceTimersByTime(1_000);
    expect(sources).toHaveLength(2);
    last().fail(2);
    vi.advanceTimersByTime(1_999);
    expect(sources).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sources).toHaveLength(3);
    last().open();
    expect(reconnects).toBe(1);
    // An open stream resets the wait.
    last().fail(2);
    vi.advanceTimersByTime(1_000);
    expect(sources).toHaveLength(4);
  });

  it("reopens at once when the network comes back", () => {
    last().open();
    last().fail(2);
    online?.();
    expect(sources).toHaveLength(2);
    expect(sources[0]?.closed).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(sources).toHaveLength(2);
  });

  it("closes the stream and stops retrying once stopped", () => {
    last().fail(2);
    client.stop();
    vi.advanceTimersByTime(60_000);
    expect(sources).toHaveLength(1);
    expect(last().closed).toBe(true);
    expect(online).toBeNull();
  });
});
