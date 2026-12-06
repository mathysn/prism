import type { Media, MediaDetail, MediaSort } from "@prism/shared";
import { type InfiniteData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { EmptyState } from "../../components/states/empty-state";
import { ErrorState } from "../../components/states/error-state";
import { Button } from "../../components/ui/button";
import { Tooltip } from "../../components/ui/tooltip";
import { ApiRequestError } from "../../lib/api-client";
import { cn } from "../../lib/cn";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { folderUrl } from "../folders/folder-format";
import { type GridPage, mediaDetailQueryOptions, mediaKeys } from "../media/media-api";
import type { MediaGridHandle } from "../media/media-grid";
import { type SwipeAxis, lockAxis, releaseSpeed, swipeOutcome } from "./swipe";
import { UNCLIPPED, flipFrom, type Box } from "./viewer-geometry";
import { preloadImage, previewOf, supportsAvif } from "./viewer-images";
import { type ViewerFolder, isFromGrid, mediaUrl } from "./viewer-paths";
import { type ViewerPlace, placeOf } from "./viewer-place";
import { ViewerSlot } from "./viewer-slot";
import { ViewerStrip } from "./viewer-strip";

/** Verre motion: 300 ms to open and close, 200 ms from one media to the next. */
const EASE = [0.3, 0.7, 0.2, 1] as const;
const OPEN = { duration: 0.3, ease: EASE };
const SLIDE = { duration: 0.2, ease: EASE };
const FADE = { duration: 0.2, ease: EASE };
/** Space between two media in the sliding track. */
const GAP = 24;
/** Media whose details and preview load ahead, on each side. */
const PRELOAD = 2;
/** The chrome fades after this long without a move (Verre Viewer). */
const CHROME_IDLE_MS = 2000;

/** Room the chrome takes around the picture: bar, film strip, arrows (desktop only). */
function pictureArea(width: number, height: number, desktop: boolean): Box {
  const [x, y] = desktop ? [88, 76] : [0, 0];
  return {
    left: x,
    top: y,
    width: Math.max(1, width - 2 * x),
    height: Math.max(1, height - 2 * y),
  };
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Whether the browser reads AVIF, known after a first test (null until then). */
let avifKnown: boolean | null = null;
function useAvifSupport(): boolean | null {
  const [reads, setReads] = useState(avifKnown);
  useEffect(() => {
    let live = true;
    void supportsAvif().then((result) => {
      avifKnown = result;
      if (live) setReads(result);
    });
    return () => {
      live = false;
    };
  }, []);
  return reads;
}

/** The media as the folder's grid knows it, while its details load (an address opened). */
function gridMediaOf(
  queries: [unknown, InfiniteData<GridPage> | undefined][],
  mediaId: string,
): Media | null {
  for (const [, data] of queries) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((item) => item.id === mediaId);
      if (found) return found;
    }
  }
  return null;
}

/**
 * The chrome (bar, arrows, strip) shows on any move or key and fades after
 * 2 s; never while the pointer or the keyboard focus is on it. A tap on a
 * touch screen shows or hides it.
 */
function useChrome() {
  const [shown, setShown] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(new Set<string>());
  const clear = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  const poke = useCallback(() => {
    setShown(true);
    clear();
    if (held.current.size > 0) return;
    timer.current = setTimeout(() => {
      setShown(false);
    }, CHROME_IDLE_MS);
  }, []);
  useEffect(() => {
    poke();
    return clear;
  }, [poke]);
  const hold = useCallback(
    (reason: string, on: boolean) => {
      if (on) held.current.add(reason);
      else held.current.delete(reason);
      poke();
    },
    [poke],
  );
  const toggle = useCallback(() => {
    setShown((was) => {
      clear();
      return !was;
    });
  }, []);
  return {
    shown,
    poke,
    toggle,
    /** Props of an element of the chrome. */
    holdProps: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse") hold("hover", true);
      },
      onPointerLeave: (event: PointerEvent) => {
        if (event.pointerType === "mouse") hold("hover", false);
      },
      onFocus: () => {
        hold("focus", true);
      },
      onBlur: () => {
        hold("focus", false);
      },
    },
  };
}

interface Drag {
  pointerId: number;
  x: number;
  y: number;
  axis: SwipeAxis | null;
  samples: { x: number; y: number; t: number }[];
}

export interface MediaViewerProps {
  folder: ViewerFolder;
  mediaId: string;
  /** The grid's order: the viewer walks the folder in the same one. */
  sort: MediaSort;
  /** The grid under the viewer: where to close to. */
  gridRef: RefObject<MediaGridHandle | null>;
}

/**
 * Full-screen viewer (Verre Viewer) of the media at `/f/:folderId/m/:mediaId`:
 * it grows out of its tile and shrinks back into it (shared transition),
 * walks the folder in the grid's order (arrow keys, buttons, swipe, film
 * strip), and closes with Escape, the back button or a swipe down. The
 * preview loads over the thumbnail; the media around it load ahead.
 */
export function MediaViewer({ folder, mediaId, sort, gridRef }: MediaViewerProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  /** The history entry's state, kept from one media to the next. */
  const historyState: unknown = location.state;
  const reduceMotion = useReducedMotion() ?? false;
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const readsAvif = useAvifSupport();
  const chrome = useChrome();

  // --- Which media, where in the folder -----------------------------------------------
  const query = useQuery(mediaDetailQueryOptions(mediaId, sort));
  const detail = query.data;
  const [anchor, setAnchor] = useState<MediaDetail | null>(null);
  if (detail && detail !== anchor) setAnchor(detail);
  const place: ViewerPlace | null =
    (detail ? placeOf(detail, mediaId) : null) ?? (anchor ? placeOf(anchor, mediaId) : null);
  const current: Media | null =
    place?.current ??
    gridMediaOf(
      queryClient.getQueriesData<InfiniteData<GridPage>>({ queryKey: mediaKeys.folder(folder.id) }),
      mediaId,
    );
  const previous = place?.previous[0] ?? null;
  const next = place?.next[0] ?? null;
  const lastIndex = useRef<number | null>(null);
  if (place) lastIndex.current = place.index;

  // --- Size of the screen -------------------------------------------------------------
  const rootRef = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState({ width: window.innerWidth, height: window.innerHeight });
  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setScreen({ width: element.clientWidth, height: element.clientHeight });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  const area = pictureArea(screen.width, screen.height, desktop);
  const pitch = screen.width + GAP;

  // --- Motion -------------------------------------------------------------------------
  const trackX = useMotionValue(0);
  const trackY = useMotionValue(0);
  const trackScale = useMotionValue(1);
  const backdrop = useMotionValue(0);
  /** Opacity of the whole viewer: fades in and out when there is no tile to grow from. */
  const layer = useMotionValue(1);
  const frameRef = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const busy = useRef<"opening" | "sliding" | "closing" | null>("opening");
  const opening = useRef<{ complete: () => void }[]>([]);

  // Opening: from the tile the media was opened from, if it is on screen.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) return;
    const frame = frameRef.current;
    // Wait for the portal, then for the picture, unless there is none to show.
    if (!rootRef.current || (!frame && !current && !query.isError)) return;
    opened.current = true;
    const tile = document.querySelector<HTMLElement>(`[data-media-id="${CSS.escape(mediaId)}"]`);
    const tileBox = tile?.getBoundingClientRect();
    const onScreen = tileBox && tileBox.bottom > 0 && tileBox.top < window.innerHeight;
    const done = () => {
      busy.current = null;
    };
    if (frame && tile && tileBox && onScreen && !reduceMotion) {
      const radius = parseFloat(
        getComputedStyle(tile.firstElementChild ?? tile).borderTopLeftRadius,
      );
      const start = flipFrom(tileBox, frame.getBoundingClientRect(), radius || 0);
      const grow = animate(
        frame,
        {
          x: [start.x, 0],
          y: [start.y, 0],
          scale: [start.scale, 1],
          clipPath: [start.clipPath, UNCLIPPED],
        },
        OPEN,
      );
      opening.current = [animate(backdrop, 1, OPEN), grow];
      void grow.then(done);
    } else {
      backdrop.set(1);
      if (reduceMotion) {
        done();
      } else {
        const fade = animate(layer, [0, 1], FADE);
        opening.current = [fade];
        void fade.then(done);
      }
    }
  });

  /** Leaves the viewer's address: back in the history if the grid opened it. */
  const leave = useCallback(() => {
    if (isFromGrid(historyState)) void navigate(-1);
    else void navigate(folderUrl(folder.id, folder.parentId === null), { replace: true });
  }, [folder, historyState, navigate]);

  const close = useCallback(async () => {
    if (busy.current === "closing") return;
    busy.current = "closing";
    setClosing(true);
    const index = lastIndex.current;
    let tile = index === null ? null : ((await gridRef.current?.reveal(index)) ?? null);
    if (tile?.dataset.mediaId !== mediaId) {
      tile = document.querySelector<HTMLElement>(`[data-media-id="${CSS.escape(mediaId)}"]`);
    }
    const frame = frameRef.current;
    const tileBox = tile?.getBoundingClientRect();
    const onScreen = tileBox && tileBox.top >= 0 && tileBox.bottom <= window.innerHeight;
    if (frame && tile && tileBox && onScreen && !reduceMotion) {
      // Back into the tile, from wherever a swipe down left the picture.
      const radius = parseFloat(
        getComputedStyle(tile.firstElementChild ?? tile).borderTopLeftRadius,
      );
      const layout = {
        left: frame.offsetLeft,
        top: frame.offsetTop,
        width: frame.offsetWidth,
        height: frame.offsetHeight,
      };
      const end = flipFrom(tileBox, layout, radius || 0);
      await Promise.all([
        animate(trackX, 0, OPEN),
        animate(trackY, 0, OPEN),
        animate(trackScale, 1, OPEN),
        animate(backdrop, 0, OPEN),
        animate(frame, { x: end.x, y: end.y, scale: end.scale, clipPath: end.clipPath }, OPEN),
      ]);
    } else if (!reduceMotion) {
      await animate(layer, 0, FADE);
    }
    setClosed(true);
    leave();
  }, [backdrop, gridRef, layer, leave, mediaId, reduceMotion, trackScale, trackX, trackY]);

  // --- From one media to the next ------------------------------------------------------
  /** Steps asked for while a slide runs (or before the media's place is known): +2, -1… */
  const queued = useRef(0);
  const resetTrack = useRef(false);
  const show = useCallback(
    (target: Media) => {
      resetTrack.current = true;
      void navigate(mediaUrl(folder, target.id), { replace: true, state: historyState });
    },
    [folder, historyState, navigate],
  );
  const go = useCallback(
    (direction: 1 | -1) => {
      if (busy.current === "sliding") {
        // Taken once this slide ends: each key press counts.
        queued.current += direction;
        return;
      }
      if (busy.current === "opening") {
        // A key pressed while the viewer opens: it ends opening at once.
        for (const animation of opening.current) animation.complete();
        busy.current = null;
      }
      if (busy.current !== null) return;
      if (!place) {
        // Where the media sits is not known yet: walk once it is.
        queued.current += direction;
        return;
      }
      const target = direction > 0 ? next : previous;
      if (!target) {
        void animate(trackX, 0, reduceMotion ? { duration: 0 } : SLIDE);
        return;
      }
      if (reduceMotion) {
        show(target);
        return;
      }
      busy.current = "sliding";
      void animate(trackX, -direction * pitch, SLIDE).then(() => {
        show(target);
      });
    },
    [next, pitch, place, previous, reduceMotion, show, trackX],
  );
  const goRef = useRef(go);
  useLayoutEffect(() => {
    goRef.current = go;
  });
  /** One of the steps asked for meanwhile; the next ones follow, slide after slide. */
  const takeQueued = () => {
    const steps = queued.current;
    if (steps === 0) return;
    const direction = steps > 0 ? 1 : -1;
    queued.current = steps - direction;
    goRef.current(direction);
  };

  // The new media is now in the middle of the track: put the track back, before paint.
  useLayoutEffect(() => {
    if (!resetTrack.current) return;
    resetTrack.current = false;
    trackX.set(0);
    if (busy.current === "sliding") busy.current = null;
    takeQueued();
  }, [mediaId, trackX]);

  // A key pressed before the media's place was known.
  const known = place !== null;
  useEffect(() => {
    if (known && busy.current === null) takeQueued();
  }, [known]);

  /** Straight to a media of the film strip; the next ones slide. */
  const jumpTo = (target: Media, offset: number) => {
    if (offset === 1 || offset === -1) go(offset);
    else if (busy.current === null) show(target);
  };

  // --- Loading ahead ------------------------------------------------------------------
  const around = place
    ? [...place.previous.slice(0, PRELOAD), ...place.next.slice(0, PRELOAD)]
    : [];
  const aroundIds = around.map((media) => media.id).join(",");
  useEffect(() => {
    if (readsAvif === null || aroundIds === "") return;
    for (const id of aroundIds.split(",")) {
      queryClient
        .query(mediaDetailQueryOptions(id, sort))
        .then((found) => {
          if (found.thumbUrl) preloadImage(found.thumbUrl);
          const preview = previewOf(found, readsAvif);
          if (preview) preloadImage(preview.url);
        })
        .catch(() => {
          // Loaded again when it is shown.
        });
    }
  }, [aroundIds, queryClient, readsAvif, sort]);

  // --- Swipes -------------------------------------------------------------------------
  const drag = useRef<Drag | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || busy.current !== null) return;
    // The buttons of a message (« Retour au dossier ») keep their clicks.
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      axis: null,
      samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") chrome.poke();
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    current.samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp });
    if (current.samples.length > 12) current.samples.shift();
    if (current.axis === null) {
      current.axis = lockAxis(dx, dy);
      // A swipe: the stage follows the pointer even off the screen.
      if (current.axis !== null) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (current.axis === "x") {
      // Past the first or last media, the track resists.
      const blocked = (dx > 0 && !previous) || (dx < 0 && !next);
      trackX.set(blocked ? dx / 4 : dx);
    } else if (current.axis === "y") {
      const down = Math.max(0, dy);
      trackY.set(dy > 0 ? dy : dy / 4);
      trackX.set(dx / 2);
      trackScale.set(1 - Math.min(down / screen.height, 1) * 0.25);
      backdrop.set(1 - Math.min(down / (screen.height * 0.5), 1) * 0.7);
    }
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (current.axis === null) {
      // A tap: on a touch screen, shows or hides the chrome.
      if (event.pointerType !== "mouse" && event.type === "pointerup") chrome.toggle();
      return;
    }
    const { vx, vy } = releaseSpeed(current.samples);
    const outcome = swipeOutcome({
      axis: current.axis,
      dx: event.clientX - current.x,
      dy: event.clientY - current.y,
      vx,
      vy,
      width: screen.width,
      height: screen.height,
    });
    if (outcome === "close") {
      void close();
    } else if (outcome === "next" && next) {
      go(1);
    } else if (outcome === "previous" && previous) {
      go(-1);
    } else {
      const back = reduceMotion ? { duration: 0 } : SLIDE;
      void animate(trackX, 0, back);
      void animate(trackY, 0, back);
      void animate(trackScale, 1, back);
      void animate(backdrop, 1, back);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    chrome.poke();
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      go(event.key === "ArrowRight" ? 1 : -1);
    }
  };

  // --- Display ------------------------------------------------------------------------
  const notFound = query.error instanceof ApiRequestError && query.error.status === 404;
  const title = current?.filename ?? (notFound ? "Média introuvable" : "Chargement…");
  const chromeShown = (chrome.shown || !current) && !closing;
  const chromeClass = cn(
    "animate-[fade-in_300ms_var(--ease-verre)] transition-opacity duration-200 ease-verre",
    !chromeShown && "pointer-events-none opacity-0",
  );
  const slots: [Media, -1 | 0 | 1][] = [];
  if (current) {
    if (previous) slots.push([previous, -1]);
    slots.push([current, 0]);
    if (next) slots.push([next, 1]);
  }
  const navButton = (direction: 1 | -1) => {
    const target = direction > 0 ? next : previous;
    const label = direction > 0 ? "Média suivant" : "Média précédent";
    const Icon = direction > 0 ? ChevronRight : ChevronLeft;
    return (
      <Tooltip label={label} shortcut={direction > 0 ? "→" : "←"} side="top">
        <button
          type="button"
          aria-label={label}
          disabled={!target}
          onClick={() => {
            go(direction);
          }}
          {...chrome.holdProps}
          className={cn(
            "absolute top-1/2 z-2 grid size-[46px] -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-glass-dark text-on-glass-dark shadow-[inset_0_0_0_1px_var(--glass-dark-line)] backdrop-blur-md transition-[background,opacity] duration-150 hover:bg-glass-dark-hover disabled:cursor-default disabled:opacity-0 max-md:hidden",
            direction > 0 ? "right-4" : "left-4",
            chromeClass,
          )}
        >
          <Icon aria-hidden="true" className="size-6" />
        </button>
      </Tooltip>
    );
  };

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={rootRef}
          data-theme="dark"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            rootRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            // Back on the tile of the media last shown, wherever the grid is.
            event.preventDefault();
            if (lastIndex.current !== null) gridRef.current?.focus(lastIndex.current);
          }}
          onKeyDown={onKeyDown}
          className="fixed inset-0 z-50 overflow-hidden text-on-glass-dark outline-none select-none"
        >
          <motion.div
            className="absolute inset-0"
            style={{ opacity: layer }}
            exit={{ opacity: 0, transition: closed ? { duration: 0 } : FADE }}
          >
            <motion.div
              aria-hidden="true"
              className="absolute inset-0 bg-viewer-bg"
              style={{ opacity: backdrop }}
            />
            <div
              className={cn(
                "absolute inset-0 touch-none",
                !chromeShown && current && "cursor-none",
              )}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerEnd}
              onPointerCancel={onPointerEnd}
            >
              <motion.div
                className="absolute inset-0"
                style={{ x: trackX, y: trackY, scale: trackScale }}
              >
                {slots.map(([media, offset]) => (
                  <ViewerSlot
                    key={media.id}
                    media={media}
                    sort={sort}
                    offset={offset}
                    area={area}
                    pitch={pitch}
                    readsAvif={readsAvif}
                    frameRef={offset === 0 ? frameRef : undefined}
                  />
                ))}
              </motion.div>
              {!current && query.isError ? (
                <div className="absolute inset-0 grid place-items-center">
                  {notFound ? (
                    <EmptyState
                      icon={ImageOff}
                      title="Ce média est introuvable"
                      text="Il a peut-être été supprimé, ou le lien est incomplet."
                      actions={
                        <Button
                          onClick={() => {
                            void close();
                          }}
                        >
                          Retour au dossier
                        </Button>
                      }
                    />
                  ) : (
                    <ErrorState
                      title="Impossible d'afficher ce média"
                      error={query.error}
                      retrying={query.isRefetching}
                      onRetry={() => void query.refetch()}
                    />
                  )}
                </div>
              ) : null}
            </div>

            <div
              className={cn(
                "absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-2 flex items-center gap-1.5 rounded-lg bg-glass-dark p-1.5 shadow-[inset_0_0_0_1px_var(--glass-dark-line),var(--shadow-lg)] backdrop-blur-md backdrop-saturate-160 md:inset-x-4 md:top-4",
                chromeClass,
              )}
              {...chrome.holdProps}
            >
              <Tooltip label="Fermer" shortcut="Échap">
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={() => {
                    void close();
                  }}
                  className="grid size-11 flex-none cursor-pointer place-items-center rounded-full text-on-glass-dark transition-colors duration-150 hover:bg-white/12 md:size-[38px]"
                >
                  <ArrowLeft aria-hidden="true" className="size-5" />
                </button>
              </Tooltip>
              <div className="flex min-w-0 flex-col px-1.5">
                <DialogPrimitive.Title className="truncate text-[13.5px] leading-5 font-semibold">
                  {title}
                </DialogPrimitive.Title>
                {place && current ? (
                  <p
                    className="truncate font-mono text-[11px] leading-4 font-medium text-white/70 tabular-nums"
                    data-testid="viewer-position"
                  >
                    {place.index + 1} / {place.total} ·{" "}
                    {dateFormat.format(new Date(current.takenAt))}
                  </p>
                ) : null}
              </div>
            </div>

            {navButton(-1)}
            {navButton(1)}

            {place && current && desktop ? (
              <ViewerStrip
                place={place}
                className={chromeClass}
                holdProps={chrome.holdProps}
                onPick={jumpTo}
              />
            ) : null}
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
