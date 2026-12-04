import { describe, expect, it } from "vitest";
import { formatBytes, formatPercent, formatRemaining, formatSpeed } from "./upload-format";

describe("upload numbers", () => {
  it("formats sizes and speeds in French decimal units", () => {
    expect(formatBytes(0)).toBe("0 o");
    expect(formatBytes(950)).toBe("950 o");
    expect(formatSpeed(4_100_000)).toBe("4,1 Mo/s");
    expect(formatBytes(250_000_000)).toBe("250 Mo");
    expect(formatBytes(10 * 1024 ** 3)).toBe("10,7 Go");
  });

  it("rounds the time left", () => {
    expect(formatRemaining(null)).toBe("");
    expect(formatRemaining(2)).toBe("5 s restantes");
    expect(formatRemaining(42)).toBe("45 s restantes");
    expect(formatRemaining(170)).toBe("3 min restantes");
    expect(formatRemaining(170, true)).toBe("3 min");
    expect(formatRemaining(3 * 3600 + 5 * 60)).toBe("3 h 05 restantes");
    expect(formatRemaining(2 * 3600)).toBe("2 h restantes");
  });

  it("floors percentages so 100 % means done", () => {
    expect(formatPercent(0.689)).toBe("68 %");
    expect(formatPercent(0.999)).toBe("99 %");
    expect(formatPercent(1)).toBe("100 %");
  });
});
