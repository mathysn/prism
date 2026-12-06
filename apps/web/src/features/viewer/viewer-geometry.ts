/** A rectangle on screen, in CSS pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a picture of `width` × `height` shows in `area`: as large as fits,
 * centered, never larger than its own pixels (a small image stays sharp).
 */
export function fitBox(width: number, height: number, area: Box): Box {
  const scale = Math.min(area.width / width, area.height / height, 1);
  const fitted = { width: width * scale, height: height * scale };
  return {
    left: area.left + (area.width - fitted.width) / 2,
    top: area.top + (area.height - fitted.height) / 2,
    ...fitted,
  };
}

/** Transform and clip that draw a picture laid out at `to` exactly over `from`. */
export interface FlipStart {
  x: number;
  y: number;
  scale: number;
  /** `inset(…)` clip in the picture's own pixels: the part showing in `from`. */
  clipPath: string;
}

/** The clip that shows a whole picture with square corners. */
export const UNCLIPPED = "inset(0px 0px 0px 0px round 0px)";

/**
 * Start of the shared transition from a tile to the viewer (and end of the
 * way back). The tile crops the picture to a square (`object-cover`), the
 * viewer shows it whole: the picture is scaled until it covers the tile,
 * moved over it, and clipped to it with the tile's rounded corners.
 */
export function flipFrom(from: Box, to: Box, radius: number): FlipStart {
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const insetX = Math.max(0, (to.width - from.width / scale) / 2);
  const insetY = Math.max(0, (to.height - from.height / scale) / 2);
  const round = radius / scale;
  return {
    x: from.left + from.width / 2 - (to.left + to.width / 2),
    y: from.top + from.height / 2 - (to.top + to.height / 2),
    scale,
    clipPath: `inset(${px(insetY)} ${px(insetX)} ${px(insetY)} ${px(insetX)} round ${px(round)})`,
  };
}

function px(value: number): string {
  return `${Math.round(value * 100) / 100}px`;
}
