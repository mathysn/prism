import { DEFAULT_MEDIA_SORT, type MediaSort, mediaSortSchema } from "@prism/shared";
import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";

/** `localStorage` key of the order chosen per folder (only the non-default ones). */
export const MEDIA_SORT_STORAGE_KEY = "prism.media.sort";

const storedSortsSchema = z.record(z.string(), mediaSortSchema);
type StoredSorts = z.infer<typeof storedSortsSchema>;

const listeners = new Set<() => void>();
let cache: { raw: string | null; sorts: StoredSorts } = { raw: null, sorts: {} };

function readRaw(): string | null {
  try {
    return localStorage.getItem(MEDIA_SORT_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The orders kept on this device, by folder id; anything unreadable counts as none. */
function readSorts(): StoredSorts {
  const raw = readRaw();
  if (raw === cache.raw) return cache.sorts;
  let sorts: StoredSorts = {};
  try {
    const parsed = storedSortsSchema.safeParse(JSON.parse(raw ?? "{}"));
    if (parsed.success) sorts = parsed.data;
  } catch {
    // Not JSON: start again from the default orders.
  }
  cache = { raw, sorts };
  return sorts;
}

/** Order of a folder's grid on this device: the one last chosen there, else by date. */
export function mediaSortOf(folderId: string): MediaSort {
  return readSorts()[folderId] ?? DEFAULT_MEDIA_SORT;
}

/** Remembers the order of a folder; the default one is not stored. */
export function setMediaSort(folderId: string, sort: MediaSort): void {
  const others = Object.fromEntries(Object.entries(readSorts()).filter(([id]) => id !== folderId));
  const next = sort === DEFAULT_MEDIA_SORT ? others : { ...others, [folderId]: sort };
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(MEDIA_SORT_STORAGE_KEY);
    else localStorage.setItem(MEDIA_SORT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private browsing or full storage: the order holds until the page is left.
    cache = { raw: readRaw(), sorts: next };
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Another tab chose an order.
  const onStorage = (event: StorageEvent) => {
    if (event.key === MEDIA_SORT_STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The order of a folder's grid and how to change it, remembered per folder. */
export function useMediaSort(folderId: string): [MediaSort, (sort: MediaSort) => void] {
  const sort = useSyncExternalStore(
    subscribe,
    () => mediaSortOf(folderId),
    () => DEFAULT_MEDIA_SORT,
  );
  const change = useCallback(
    (next: MediaSort) => {
      setMediaSort(folderId, next);
    },
    [folderId],
  );
  return [sort, change];
}
