import type { MediaProgress } from "@prism/shared";
import { useSyncExternalStore } from "react";

/**
 * Last progress of the media being processed, kept apart from the query
 * cache: a video sends a progress every second or so, and only its tile and
 * the panel row re-render.
 */
class ProgressStore {
  readonly #progress = new Map<string, MediaProgress>();
  readonly #listeners = new Map<string, Set<() => void>>();

  get(mediaId: string): MediaProgress | undefined {
    return this.#progress.get(mediaId);
  }

  set(mediaId: string, progress: MediaProgress): void {
    this.#progress.set(mediaId, progress);
    this.#notify(mediaId);
  }

  delete(mediaId: string): void {
    if (this.#progress.delete(mediaId)) this.#notify(mediaId);
  }

  clear(): void {
    const ids = [...this.#progress.keys()];
    this.#progress.clear();
    for (const id of ids) this.#notify(id);
  }

  subscribe(mediaId: string, listener: () => void): () => void {
    let listeners = this.#listeners.get(mediaId);
    if (!listeners) {
      listeners = new Set();
      this.#listeners.set(mediaId, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(mediaId);
    };
  }

  #notify(mediaId: string): void {
    for (const listener of this.#listeners.get(mediaId) ?? []) listener();
  }
}

export const progressStore = new ProgressStore();

/** Live progress of a media, or `fallback` (the panel's last read) until one arrives. */
export function useMediaProgress(
  mediaId: string,
  fallback: MediaProgress | null = null,
): MediaProgress | null {
  const live = useSyncExternalStore(
    (listener) => progressStore.subscribe(mediaId, listener),
    () => progressStore.get(mediaId),
  );
  return live ?? fallback;
}
