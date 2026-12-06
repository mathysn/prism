import { describe, expect, it } from "vitest";
import { fitBox, flipFrom } from "./viewer-geometry";

const screen = { left: 0, top: 0, width: 1000, height: 800 };

describe("fitBox", () => {
  it("fits a picture in the area, centered", () => {
    expect(fitBox(4000, 3000, screen)).toEqual({ left: 0, top: 25, width: 1000, height: 750 });
    expect(fitBox(1500, 3000, screen)).toEqual({ left: 300, top: 0, width: 400, height: 800 });
  });

  it("never enlarges a small picture", () => {
    expect(fitBox(200, 100, screen)).toEqual({ left: 400, top: 350, width: 200, height: 100 });
  });
});

describe("flipFrom", () => {
  it("covers the square tile with the landscape picture, clipped to the tile", () => {
    const tile = { left: 100, top: 100, width: 150, height: 150 };
    const picture = { left: 0, top: 25, width: 1000, height: 750 };
    const start = flipFrom(tile, picture, 8);
    // Its height fills the tile: 150 / 750.
    expect(start.scale).toBeCloseTo(0.2);
    expect(start.x).toBeCloseTo(175 - 500);
    expect(start.y).toBeCloseTo(175 - 400);
    // 750 px of its width show (150 / 0.2): 125 px off each side; corners of 8 px on screen.
    expect(start.clipPath).toBe("inset(0px 125px 0px 125px round 40px)");
  });

  it("clips the top and bottom of a portrait picture", () => {
    const start = flipFrom(
      { left: 0, top: 0, width: 100, height: 100 },
      { left: 0, top: 0, width: 400, height: 800 },
      0,
    );
    expect(start.scale).toBeCloseTo(0.25);
    expect(start.clipPath).toBe("inset(200px 0px 200px 0px round 0px)");
  });
});
