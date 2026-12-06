import { describe, expect, it } from "vitest";
import { isFromGrid, mediaUrl, pageKeyOf } from "./viewer-paths";

const MEDIA = "10000000-0000-4000-8000-000000000001";
const FOLDER = "00000000-0000-4000-8000-0000000000a3";

describe("mediaUrl", () => {
  it("puts the media under its folder, the root under its alias", () => {
    expect(mediaUrl({ id: FOLDER, parentId: "x" }, MEDIA)).toBe(`/f/${FOLDER}/m/${MEDIA}`);
    expect(mediaUrl({ id: FOLDER, parentId: null }, MEDIA)).toBe(`/f/root/m/${MEDIA}`);
  });
});

describe("pageKeyOf", () => {
  it("names the folder page under the viewer", () => {
    expect(pageKeyOf(`/f/${FOLDER}/m/${MEDIA}`)).toBe(`/f/${FOLDER}`);
    expect(pageKeyOf(`/f/${FOLDER}`)).toBe(`/f/${FOLDER}`);
    expect(pageKeyOf(`/f/root/m/${MEDIA}`)).toBe("/");
    expect(pageKeyOf("/")).toBe("/");
    expect(pageKeyOf("/corbeille")).toBe("/corbeille");
  });
});

describe("isFromGrid", () => {
  it("reads the state the grid leaves", () => {
    expect(isFromGrid({ fromGrid: true })).toBe(true);
    expect(isFromGrid(null)).toBe(false);
    expect(isFromGrid({ fromGrid: "yes" })).toBe(false);
  });
});
