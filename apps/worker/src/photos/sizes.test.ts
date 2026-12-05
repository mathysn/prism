import { describe, expect, it } from "vitest";
import { previewSize, thumbSize } from "./sizes";

describe("thumbSize", () => {
  it("brings the short side to 400 px, keeping the ratio", () => {
    expect(thumbSize({ width: 4000, height: 3000 })).toEqual({ width: 533, height: 400 });
    expect(thumbSize({ width: 2000, height: 3000 })).toEqual({ width: 400, height: 600 });
  });

  it("caps a panorama's long side at 1200 px", () => {
    expect(thumbSize({ width: 12_000, height: 2000 })).toEqual({ width: 1200, height: 200 });
  });

  it("never enlarges a small image", () => {
    expect(thumbSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
  });
});

describe("previewSize", () => {
  it("fits the image in 2048 px", () => {
    expect(previewSize({ width: 6000, height: 4000 })).toEqual({ width: 2048, height: 1365 });
    expect(previewSize({ width: 2000, height: 3000 })).toEqual({ width: 1365, height: 2048 });
  });

  it("never enlarges a small image", () => {
    expect(previewSize({ width: 800, height: 500 })).toEqual({ width: 800, height: 500 });
  });
});
