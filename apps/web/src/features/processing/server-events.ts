import { EVENTS_PATH, type ServerEvent, serverEventSchema } from "@prism/shared";
import { apiUrl } from "../../lib/api-client";

/** The browser's EventSource, or a stand-in in tests. */
export type EventSourceFactory = (url: string) => EventSource;

/** `EventSource.readyState` values (the class is not there in tests). */
const OPEN = 1;
const CLOSED = 2;

/** Calls `listener` when the network comes back; returns the unsubscribe function. */
export type OnlineSubscription = (listener: () => void) => () => void;

function onWindowOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  return () => {
    window.removeEventListener("online", listener);
  };
}

export interface ServerEventsOptions {
  onEvent: (event: ServerEvent) => void;
  /**
   * The stream is open again after a cut: events may have been missed, the
   * views reload what they show.
   */
  onReconnect: () => void;
  createSource?: EventSourceFactory;
  onOnline?: OnlineSubscription;
  /** First wait before reopening a closed stream, doubled up to `maxDelayMs`. */
  minDelayMs?: number;
  maxDelayMs?: number;
}

const EVENT_TYPES = ["media.status", "media.progress"] as const satisfies ServerEvent["type"][];

/**
 * Client of `GET /events` (US-15). The browser's EventSource reconnects by
 * itself after a network cut; but an error status (API restarting behind a
 * proxy, 401) closes it for good: then the stream is reopened here, waiting
 * 1 s, 2 s, 4 s… up to 30 s, and at once when the network comes back. A
 * reopened stream calls `onReconnect`, since nothing is replayed.
 */
export class ServerEvents {
  readonly #options: Required<ServerEventsOptions>;
  #source: EventSource | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #delay: number;
  #opened = false;
  #stopped = true;
  #offOnline: (() => void) | null = null;

  constructor(options: ServerEventsOptions) {
    this.#options = {
      createSource: (url) => new EventSource(url),
      onOnline: onWindowOnline,
      minDelayMs: 1_000,
      maxDelayMs: 30_000,
      ...options,
    };
    this.#delay = this.#options.minDelayMs;
  }

  start(): void {
    if (!this.#stopped) return;
    this.#stopped = false;
    this.#offOnline = this.#options.onOnline(this.#onOnline);
    this.#open();
  }

  stop(): void {
    this.#stopped = true;
    this.#offOnline?.();
    this.#offOnline = null;
    this.#clearTimer();
    this.#source?.close();
    this.#source = null;
  }

  readonly #onOnline = () => {
    if (this.#source?.readyState !== OPEN) this.#reopen();
  };

  #open(): void {
    const source = this.#options.createSource(apiUrl(EVENTS_PATH));
    this.#source = source;
    source.onopen = () => {
      this.#delay = this.#options.minDelayMs;
      if (this.#opened) this.#options.onReconnect();
      this.#opened = true;
    };
    source.onerror = () => {
      // CONNECTING: the browser retries on its own. CLOSED: it gave up.
      if (source.readyState === CLOSED) this.#schedule();
    };
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (message: MessageEvent<string>) => {
        this.#dispatch(message.data);
      });
    }
  }

  #dispatch(data: string): void {
    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    const parsed = serverEventSchema.safeParse(payload);
    if (parsed.success) this.#options.onEvent(parsed.data);
  }

  #schedule(): void {
    if (this.#stopped || this.#timer !== null) return;
    this.#source?.close();
    this.#source = null;
    const delay = this.#delay;
    this.#delay = Math.min(delay * 2, this.#options.maxDelayMs);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (!this.#stopped) this.#open();
    }, delay);
  }

  #reopen(): void {
    if (this.#stopped) return;
    this.#clearTimer();
    this.#source?.close();
    this.#open();
  }

  #clearTimer(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}
