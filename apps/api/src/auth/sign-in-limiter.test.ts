import { describe, expect, it } from "vitest";
import { SlidingWindowLimiter } from "./sign-in-limiter";

function limiterAt(start = 0) {
  const clock = { now: start };
  const limiter = new SlidingWindowLimiter({ max: 5, windowS: 60, now: () => clock.now });
  return { limiter, clock };
}

describe("SlidingWindowLimiter", () => {
  it("allows 5 attempts per minute and counts down what is left", () => {
    const { limiter } = limiterAt();
    const remaining = Array.from({ length: 5 }, () => limiter.hit("1.2.3.4").remaining);
    expect(remaining).toEqual([4, 3, 2, 1, 0]);
    expect(limiter.hit("1.2.3.4")).toEqual({ allowed: false, remaining: 0, retryAfterS: 60 });
  });

  it("keeps one budget per key", () => {
    const { limiter } = limiterAt();
    for (let i = 0; i < 5; i++) limiter.hit("1.2.3.4");
    expect(limiter.hit("5.6.7.8").allowed).toBe(true);
  });

  it("frees an attempt once the oldest leaves the window", () => {
    const { limiter, clock } = limiterAt();
    limiter.hit("ip");
    clock.now = 20_000;
    for (let i = 0; i < 4; i++) limiter.hit("ip");
    clock.now = 59_000;
    expect(limiter.hit("ip")).toMatchObject({ allowed: false, retryAfterS: 1 });
    clock.now = 60_001;
    expect(limiter.hit("ip")).toEqual({ allowed: true, remaining: 0, retryAfterS: 0 });
  });

  it("does not count refused attempts", () => {
    const { limiter, clock } = limiterAt();
    for (let i = 0; i < 8; i++) limiter.hit("ip");
    clock.now = 60_001;
    expect(limiter.hit("ip").remaining).toBe(4);
  });
});
