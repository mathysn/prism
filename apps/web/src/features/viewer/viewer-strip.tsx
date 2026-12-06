import type { Media } from "@prism/shared";
import type { FocusEvent, PointerEvent } from "react";
import { cn } from "../../lib/cn";
import { BlurhashFill } from "../media/blurhash-fill";
import type { ViewerPlace } from "./viewer-place";

/** Media of the strip on each side of the current one. */
const STRIP_SIDE = 4;

export interface ViewerStripProps {
  place: ViewerPlace;
  className?: string;
  holdProps: {
    onPointerEnter: (event: PointerEvent) => void;
    onPointerLeave: (event: PointerEvent) => void;
    onFocus: (event: FocusEvent) => void;
    onBlur: (event: FocusEvent) => void;
  };
  /** A media of the strip was picked, `offset` places from the current one. */
  onPick: (media: Media, offset: number) => void;
}

/**
 * Film strip of the viewer (Verre `vr-strip`, desktop): the media around the
 * current one, in the grid's order, the current one outlined.
 */
export function ViewerStrip({ place, className, holdProps, onPick }: ViewerStripProps) {
  const before = place.previous.slice(0, STRIP_SIDE).reverse();
  const after = place.next.slice(0, STRIP_SIDE);
  const items: [Media, number][] = [
    ...before.map((media, i): [Media, number] => [media, i - before.length]),
    [place.current, 0],
    ...after.map((media, i): [Media, number] => [media, i + 1]),
  ];
  return (
    <nav
      aria-label="Pellicule"
      {...holdProps}
      className={cn(
        "absolute bottom-3.5 left-1/2 z-2 flex max-w-[calc(100%-32px)] -translate-x-1/2 gap-1 overflow-hidden rounded-md bg-glass-dark p-1.5 shadow-[inset_0_0_0_1px_var(--glass-dark-line),var(--shadow-lg)] backdrop-blur-md backdrop-saturate-160",
        className,
      )}
    >
      {items.map(([media, offset]) => (
        <button
          key={media.id}
          type="button"
          aria-label={media.filename}
          aria-current={offset === 0 ? "true" : undefined}
          onClick={() => {
            if (offset !== 0) onPick(media, offset);
          }}
          className={cn(
            "relative size-[38px] flex-none cursor-pointer overflow-hidden rounded-[7px] bg-white/8 transition-opacity duration-150",
            offset === 0 ? "opacity-100 ring-2 ring-white" : "opacity-60 hover:opacity-90",
          )}
        >
          {media.blurhash ? <BlurhashFill hash={media.blurhash} /> : null}
          {media.thumbUrl ? (
            <img
              src={media.thumbUrl}
              alt=""
              draggable={false}
              className="absolute inset-0 size-full object-cover"
            />
          ) : null}
        </button>
      ))}
    </nav>
  );
}
