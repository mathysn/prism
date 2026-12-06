import type { Media, MediaSort } from "@prism/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { type Range, defaultRangeExtractor, useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  type KeyboardEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ErrorState } from "../../components/states/error-state";
import { nextGridIndex } from "../folders/grid-navigation";
import { gridLayout } from "./grid-layout";
import { THUMB_URLS_FRESH_MS, folderMediaQueryOptions } from "./media-api";
import { MediaTile } from "./media-tile";
import { type ViewerFolder, mediaUrl } from "../viewer/viewer-paths";

/** Rows drawn above and below the screen, so a fast scroll does not show gaps. */
const OVERSCAN_ROWS = 4;
/** The next page is asked for when the screen gets this many rows from the last loaded one. */
const PREFETCH_ROWS = 6;

/** Distance from the top of the document, ignoring transforms (the page's entrance). */
function documentTop(element: HTMLElement): number {
  let top = 0;
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.offsetParent as HTMLElement | null
  ) {
    top += node.offsetTop;
  }
  return top;
}

/** Width and position in the page of the grid, followed as the window and the page change. */
function useGridBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, top: 0 });
  const update = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const next = { width: element.clientWidth, top: documentTop(element) };
    setBox((previous) =>
      previous.width === next.width && previous.top === next.top ? previous : next,
    );
  }, []);
  useLayoutEffect(() => {
    update();
    const element = ref.current;
    if (!element) return;
    // The grid's width, and what is above it (sub-folders loading, breadcrumb).
    const observer = new ResizeObserver(update);
    observer.observe(element);
    const main = element.closest("main");
    if (main) observer.observe(main);
    return () => {
      observer.disconnect();
    };
  }, [update]);
  return { ref, ...box };
}

/**
 * Keyboard focus in a virtualized grid: one tile in the tab order (the last
 * one focused), arrow keys, Home / End and Page Up / Down move it, scrolling
 * the grid as needed. The tile with the focus stays drawn when it leaves the
 * screen, so the focus is never lost to a scroll.
 */
function useVirtualFocus({
  count,
  columns,
  pageRows,
  scrollToRow,
}: {
  count: number;
  columns: number;
  pageRows: number;
  scrollToRow: (row: number) => void;
}) {
  const [active, setActive] = useState(0);
  const current = Math.min(active, Math.max(count - 1, 0));
  const focusNext = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Once the tile asked for is drawn, it takes the focus.
  useEffect(() => {
    const index = focusNext.current;
    if (index === null) return;
    const tile = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${index}"] [data-grid-item]`,
    );
    if (!tile) return;
    focusNext.current = null;
    tile.focus({ preventScroll: true });
  });

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey || count === 0) return;
      const pageStep = columns * Math.max(1, pageRows - 1);
      const next =
        event.key === "PageDown"
          ? Math.min(current + pageStep, count - 1)
          : event.key === "PageUp"
            ? Math.max(current - pageStep, 0)
            : nextGridIndex(event.key, current, count, columns);
      if (next === null) return;
      event.preventDefault();
      if (next === current) return;
      setActive(next);
      focusNext.current = next;
      scrollToRow(Math.floor(next / columns));
    },
    [columns, count, current, pageRows, scrollToRow],
  );

  const onFocusIndex = useCallback((index: number) => {
    setActive(index);
  }, []);

  /** Gives the focus to a tile (the viewer closing on it), now or once drawn. */
  const focusIndex = useCallback((index: number) => {
    setActive(index);
    const tile = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${index}"] [data-grid-item]`,
    );
    if (tile) tile.focus({ preventScroll: true });
    else focusNext.current = index;
  }, []);

  return { listRef, current, onKeyDown, onFocusIndex, focusIndex, setActive };
}

/** What the viewer asks of the grid it opened from. */
export interface MediaGridHandle {
  /**
   * Makes the tile at `index` the grid's tab stop, scrolls it into view if
   * it is not, and gives its element once drawn (null if not loaded yet).
   */
  reveal: (index: number) => Promise<HTMLElement | null>;
  /** Focuses the tile at `index`. */
  focus: (index: number) => void;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

function isOnScreen(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.top >= 0 && box.bottom <= window.innerHeight;
}

/**
 * The folder's media in the order chosen, in a virtualized grid (TanStack
 * Virtual, the page scrolls): only the rows near the screen are drawn, 3 to 8
 * columns depending on the width. The grid takes the height of every media
 * of the folder at once; the pages load as the screen gets near them, the
 * tiles not loaded yet showing as placeholders. Statuses stay live (US-15).
 */
export function MediaGrid({
  folder,
  sort,
  count,
  label,
  handleRef,
}: {
  folder: ViewerFolder;
  sort: MediaSort;
  /** Number of media announced by the folder: the grid's height before they load. */
  count: number;
  label: string;
  handleRef?: Ref<MediaGridHandle>;
}) {
  const folderId = folder.id;
  const query = useInfiniteQuery(folderMediaQueryOptions(folderId, sort));
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, refetch, isFetching } = query;
  const items = useMemo<Media[]>(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  const loaded = items.length;
  const more = query.isPending || hasNextPage;
  const total = more ? Math.max(loaded, count) : loaded;

  const box = useGridBox();
  const layout = gridLayout(box.width);
  const { columns, gap, tile } = layout;
  const rows = Math.ceil(total / columns);
  const pageRows = Math.max(1, Math.floor(window.innerHeight / layout.rowHeight));

  const activeRow = useRef(0);
  const virtualizer = useWindowVirtualizer({
    count: rows,
    estimateSize: () => tile,
    gap,
    overscan: OVERSCAN_ROWS,
    scrollMargin: box.top,
    // Rows follow the scroll in React's own rhythm, not in a sync render per scroll event.
    useFlushSync: false,
    // The row of the focused tile stays drawn, wherever the page is scrolled.
    rangeExtractor: useCallback((range: Range) => {
      const indexes = defaultRangeExtractor(range);
      const row = activeRow.current;
      if (row < range.count && !indexes.includes(row)) {
        indexes.push(row);
        indexes.sort((a, b) => a - b);
      }
      return indexes;
    }, []),
  });

  // A new width changes the size of every row.
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, tile, gap, columns]);

  const scrollToRow = useCallback(
    (row: number) => {
      virtualizer.scrollToIndex(row, { align: "auto" });
    },
    [virtualizer],
  );
  const focus = useVirtualFocus({ count: loaded, columns, pageRows, scrollToRow });
  activeRow.current = Math.floor(focus.current / columns);

  const { listRef, focusIndex, setActive } = focus;
  useImperativeHandle(
    handleRef,
    () => ({
      reveal: async (index) => {
        const row = Math.floor(index / columns);
        activeRow.current = row;
        setActive(index);
        const tileAt = () => listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
        const drawn = tileAt();
        if (drawn && isOnScreen(drawn)) return drawn;
        virtualizer.scrollToIndex(row, { align: "center" });
        // The scroll, then the rows it brings in.
        await nextFrame();
        await nextFrame();
        return tileAt() ?? null;
      },
      focus: focusIndex,
    }),
    [columns, focusIndex, listRef, setActive, virtualizer],
  );

  const virtualRows = virtualizer.getVirtualItems();
  const lastRow = virtualRows.at(-1)?.index ?? 0;

  // Near the end of what is loaded: the next page.
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    if ((lastRow + 1 + PREFETCH_ROWS) * columns >= loaded) void fetchNextPage();
  }, [columns, fetchNextPage, hasNextPage, isFetchingNextPage, lastRow, loaded]);

  // A thumbnail that does not load from a page fetched a while ago: its signed
  // URL expired, reload the pages (all of them, from the first).
  const oldestPage = data ? Math.min(...data.pages.map((page) => page.fetchedAt)) : Date.now();
  // A burst of failing tiles reloads once: no new reload while one runs.
  const onThumbError = useCallback(() => {
    if (isFetching || Date.now() - oldestPage <= THUMB_URLS_FRESH_MS) return;
    void refetch({ cancelRefetch: false });
  }, [oldestPage, isFetching, refetch]);

  if (query.isError && data === undefined) {
    return (
      <ErrorState
        title="Impossible d'afficher les photos"
        error={query.error}
        retrying={query.isRefetching}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div ref={box.ref} className="w-full">
      <div
        ref={focus.listRef}
        role="list"
        aria-label={label}
        aria-busy={query.isPending || isFetchingNextPage}
        onKeyDown={focus.onKeyDown}
        className="relative w-full"
        style={{ height: box.width > 0 ? virtualizer.getTotalSize() : undefined }}
      >
        {box.width > 0
          ? virtualRows.map((row) => {
              const first = row.index * columns;
              const last = Math.min(first + columns, total);
              return (
                <div
                  key={row.key}
                  role="none"
                  // Its size is known: what happens in a row stays in it (layout, paint).
                  className="absolute inset-x-0 top-0 grid [contain:strict]"
                  style={{
                    height: tile,
                    gap,
                    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    transform: `translateY(${row.start - virtualizer.options.scrollMargin}px)`,
                  }}
                >
                  {Array.from({ length: last - first }, (_, offset) => {
                    const index = first + offset;
                    const media = items[index];
                    return media ? (
                      <MediaTile
                        key={media.id}
                        media={media}
                        href={mediaUrl(folder, media.id)}
                        index={index}
                        setSize={total}
                        tabIndex={index === focus.current ? 0 : -1}
                        onFocusIndex={focus.onFocusIndex}
                        onThumbError={onThumbError}
                      />
                    ) : (
                      // Not loaded yet: a still placeholder, cheaper than a shimmer by the hundred.
                      <div
                        key={`placeholder-${index}`}
                        aria-hidden="true"
                        data-placeholder=""
                        className="rounded-lg bg-tint-1 max-sm:rounded-md"
                      />
                    );
                  })}
                </div>
              );
            })
          : null}
      </div>
    </div>
  );
}
