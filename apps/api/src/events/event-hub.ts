import type { ServerEvent } from "@prism/shared";

export type ServerEventListener = (event: ServerEvent) => void;

/**
 * Fan-out of the server events to the open `GET /events` streams, per user:
 * an event published for a user only reaches that user's streams. In memory,
 * one per API process: every process relays the queue events on its own.
 */
export class EventHub {
  readonly #listeners = new Map<string, Set<ServerEventListener>>();
  readonly #closing = new AbortController();

  /** Aborted by `close`: the streams end, so the HTTP server can stop. */
  get closed(): AbortSignal {
    return this.#closing.signal;
  }

  close(): void {
    this.#closing.abort();
  }

  /** Returns the unsubscribe function. */
  subscribe(userId: string, listener: ServerEventListener): () => void {
    let listeners = this.#listeners.get(userId);
    if (!listeners) {
      listeners = new Set();
      this.#listeners.set(userId, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.#listeners.get(userId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.#listeners.delete(userId);
    };
  }

  publish(userId: string, event: ServerEvent): void {
    const listeners = this.#listeners.get(userId);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("[api] event listener failed:", error);
      }
    }
  }

  /** Open streams, all users together: with none, the relay skips the database. */
  get size(): number {
    let count = 0;
    for (const listeners of this.#listeners.values()) count += listeners.size;
    return count;
  }
}
