import { describe, expect, it } from "vitest";
import { ancestorIds, descendantsPattern, folderPath } from "./folder-path";

describe("folder paths", () => {
  it("builds paths from ancestor ids", () => {
    const root = folderPath(null, "r");
    expect(root).toBe("/r/");
    expect(folderPath(folderPath(root, "a"), "b")).toBe("/r/a/b/");
  });

  it("lists ancestors without the folder itself", () => {
    expect(ancestorIds("/r/a/b/")).toEqual(["r", "a"]);
    expect(ancestorIds("/r/")).toEqual([]);
  });

  it("matches strict descendants and escapes LIKE wildcards", () => {
    expect(descendantsPattern("/r/a/")).toBe("/r/a/_%");
    expect(descendantsPattern("/r/a_%/")).toBe("/r/a\\_\\%/_%");
  });
});
