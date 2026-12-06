import { describe, expect, it } from "vitest";
import { gridLayout } from "./grid-layout";

describe("gridLayout", () => {
  it("keeps 3 columns 3 px apart on a phone, down to 360 px", () => {
    expect(gridLayout(328)).toMatchObject({ columns: 3, gap: 3 });
    expect(gridLayout(358)).toMatchObject({ columns: 3, gap: 3 });
  });

  it("adds columns as the grid widens, up to 8", () => {
    expect(gridLayout(712).columns).toBe(6);
    expect(gridLayout(1000).columns).toBe(8);
    expect(gridLayout(2400).columns).toBe(8);
  });

  it("fills the width with square tiles", () => {
    const { columns, gap, tile, rowHeight } = gridLayout(1000);
    expect(tile * columns + gap * (columns - 1)).toBeCloseTo(1000);
    expect(rowHeight).toBeCloseTo(tile + gap);
  });
});
