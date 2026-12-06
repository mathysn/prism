import { describe, expect, it } from "vitest";
import { lockAxis, releaseSpeed, swipeOutcome } from "./swipe";

const size = { width: 400, height: 800 };

describe("lockAxis", () => {
  it("waits for a few pixels, then follows the main direction", () => {
    expect(lockAxis(4, 3)).toBeNull();
    expect(lockAxis(-14, 6)).toBe("x");
    expect(lockAxis(5, 20)).toBe("y");
  });
});

describe("swipeOutcome", () => {
  it("goes to the next media to the left, the previous to the right", () => {
    expect(swipeOutcome({ axis: "x", dx: -120, dy: 0, vx: 0, vy: 0, ...size })).toBe("next");
    expect(swipeOutcome({ axis: "x", dx: 120, dy: 0, vx: 0, vy: 0, ...size })).toBe("previous");
  });

  it("takes a short flick, not a slow short move", () => {
    expect(swipeOutcome({ axis: "x", dx: -40, dy: 0, vx: -0.8, vy: 0, ...size })).toBe("next");
    expect(swipeOutcome({ axis: "x", dx: -40, dy: 0, vx: -0.1, vy: 0, ...size })).toBe("cancel");
    // Moving back at release: no.
    expect(swipeOutcome({ axis: "x", dx: -40, dy: 0, vx: 0.8, vy: 0, ...size })).toBe("cancel");
  });

  it("closes on a swipe down, never up", () => {
    expect(swipeOutcome({ axis: "y", dx: 0, dy: 160, vx: 0, vy: 0, ...size })).toBe("close");
    expect(swipeOutcome({ axis: "y", dx: 0, dy: 40, vx: 0, vy: 0.9, ...size })).toBe("close");
    expect(swipeOutcome({ axis: "y", dx: 0, dy: -300, vx: 0, vy: -1, ...size })).toBe("cancel");
    expect(swipeOutcome({ axis: "y", dx: 0, dy: 60, vx: 0, vy: 0.1, ...size })).toBe("cancel");
  });
});

describe("releaseSpeed", () => {
  it("measures the last 100 ms", () => {
    expect(
      releaseSpeed([
        { x: 0, y: 0, t: 0 },
        { x: 50, y: 0, t: 200 },
        { x: 60, y: 10, t: 250 },
        { x: 100, y: 20, t: 300 },
      ]),
    ).toEqual({ vx: 0.5, vy: 0.2 });
    expect(releaseSpeed([])).toEqual({ vx: 0, vy: 0 });
  });
});
