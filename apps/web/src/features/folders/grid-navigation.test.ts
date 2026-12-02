import { describe, expect, it } from "vitest";
import { nextGridIndex } from "./grid-navigation";

// 3 columns, 8 items:
//  0 1 2
//  3 4 5
//  6 7
describe("nextGridIndex", () => {
  const move = (key: string, index: number) => nextGridIndex(key, index, 8, 3);

  it("moves left and right along the reading order", () => {
    expect(move("ArrowRight", 2)).toBe(3);
    expect(move("ArrowLeft", 3)).toBe(2);
  });

  it("moves up and down by one row", () => {
    expect(move("ArrowDown", 1)).toBe(4);
    expect(move("ArrowUp", 4)).toBe(1);
  });

  it("stays put at the edges", () => {
    expect(move("ArrowLeft", 0)).toBeNull();
    expect(move("ArrowRight", 7)).toBeNull();
    expect(move("ArrowUp", 2)).toBeNull();
    expect(move("ArrowDown", 5)).toBeNull();
  });

  it("jumps to the first and last item with Home and End", () => {
    expect(move("Home", 5)).toBe(0);
    expect(move("End", 1)).toBe(7);
  });

  it("ignores other keys", () => {
    expect(move("Enter", 1)).toBeNull();
    expect(move("a", 1)).toBeNull();
  });
});
