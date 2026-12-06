/** Distance a finger moves before a swipe takes a direction. */
export const SWIPE_LOCK_PX = 10;

export type SwipeAxis = "x" | "y";

/** The direction a swipe follows once it moved enough, or null until then. */
export function lockAxis(dx: number, dy: number): SwipeAxis | null {
  if (Math.hypot(dx, dy) < SWIPE_LOCK_PX) return null;
  return Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
}

export interface SwipeEnd {
  axis: SwipeAxis;
  /** Distance moved and speed at release (px, px/ms). */
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  /** Size of the viewer. */
  width: number;
  height: number;
}

export type SwipeOutcome = "previous" | "next" | "close" | "cancel";

/** A flick counts below the distance: this fast (px/ms), and a little way. */
const FLICK_SPEED = 0.45;
const FLICK_MIN_PX = 24;

/**
 * What a released swipe does: sideways past a fifth of the width (or a
 * flick), the next or previous media; down past a sixth of the height (or
 * a flick down), close; anything else springs back.
 */
export function swipeOutcome({ axis, dx, dy, vx, vy, width, height }: SwipeEnd): SwipeOutcome {
  if (axis === "x") {
    const far = Math.abs(dx) > width / 5;
    const flick = Math.abs(vx) > FLICK_SPEED && Math.abs(dx) > FLICK_MIN_PX && vx * dx > 0;
    if (!far && !flick) return "cancel";
    return dx < 0 ? "next" : "previous";
  }
  const far = dy > height / 6;
  const flick = vy > FLICK_SPEED && dy > FLICK_MIN_PX;
  return far || flick ? "close" : "cancel";
}

/** Speed of a pointer from its recent positions (px/ms), over the last 100 ms. */
export function releaseSpeed(samples: readonly { x: number; y: number; t: number }[]): {
  vx: number;
  vy: number;
} {
  const last = samples.at(-1);
  if (!last) return { vx: 0, vy: 0 };
  const first = samples.find((sample) => last.t - sample.t <= 100) ?? last;
  const dt = last.t - first.t;
  if (dt <= 0) return { vx: 0, vy: 0 };
  return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
}
