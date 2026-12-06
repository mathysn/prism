import { describe, expect, it } from "vitest";
import { formatDuration, spokenDuration } from "./media-format";

describe("formatDuration", () => {
  it("writes minutes and seconds, hours when needed", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(42.4)).toBe("0:42");
    expect(formatDuration(725)).toBe("12:05");
    expect(formatDuration(3729)).toBe("1:02:09");
  });
});

describe("spokenDuration", () => {
  it("says each unit", () => {
    expect(spokenDuration(0)).toBe("0 s");
    expect(spokenDuration(65)).toBe("1 min 5 s");
    expect(spokenDuration(3600)).toBe("1 h");
  });
});
