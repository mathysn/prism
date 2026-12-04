import { describe, expect, it } from "vitest";
import { availableFilename, splitExtension } from "./available-filename";

describe("availableFilename", () => {
  it("keeps a free name", () => {
    expect(availableFilename("IMG.jpg", new Set(["Autre.jpg"]))).toBe("IMG.jpg");
  });

  it("takes the first free suffix before the extension", () => {
    expect(availableFilename("IMG.jpg", new Set(["IMG.jpg"]))).toBe("IMG (1).jpg");
    expect(availableFilename("IMG.jpg", new Set(["IMG.jpg", "IMG (1).jpg"]))).toBe("IMG (2).jpg");
    expect(availableFilename("IMG.jpg", new Set(["IMG.jpg", "IMG (2).jpg"]))).toBe("IMG (1).jpg");
  });

  it("handles names without or with several dots", () => {
    expect(availableFilename("notes", new Set(["notes"]))).toBe("notes (1)");
    expect(availableFilename("a.b.mp4", new Set(["a.b.mp4"]))).toBe("a.b (1).mp4");
    expect(splitExtension(".hidden")).toEqual([".hidden", ""]);
  });
});
