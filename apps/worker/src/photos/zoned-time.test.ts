import { describe, expect, it } from "vitest";
import { isTimeZone, wallTimeToDate } from "./zoned-time";

const at = (year: number, month: number, day: number, hour: number, minute = 0) => ({
  year,
  month,
  day,
  hour,
  minute,
  second: 0,
  millisecond: 0,
});

describe("wallTimeToDate", () => {
  it("reads a time in Paris, summer and winter", () => {
    expect(wallTimeToDate(at(2024, 7, 14, 18, 32), "Europe/Paris").toISOString()).toBe(
      "2024-07-14T16:32:00.000Z",
    );
    expect(wallTimeToDate(at(2025, 1, 5, 9, 0), "Europe/Paris").toISOString()).toBe(
      "2025-01-05T08:00:00.000Z",
    );
  });

  it("reads a time west of UTC and at UTC", () => {
    expect(wallTimeToDate(at(2025, 6, 1, 12), "America/Montreal").toISOString()).toBe(
      "2025-06-01T16:00:00.000Z",
    );
    expect(wallTimeToDate(at(2025, 6, 1, 12), "UTC").toISOString()).toBe(
      "2025-06-01T12:00:00.000Z",
    );
  });

  it("stays within an hour around a DST change", () => {
    // 02:30 does not exist in Paris on 2025-03-30.
    const skipped = wallTimeToDate(at(2025, 3, 30, 2, 30), "Europe/Paris").getTime();
    expect(Math.abs(skipped - Date.UTC(2025, 2, 30, 1, 0))).toBeLessThanOrEqual(3600_000);
  });
});

describe("isTimeZone", () => {
  it("knows IANA names only", () => {
    expect(isTimeZone("Europe/Paris")).toBe(true);
    expect(isTimeZone("Paris")).toBe(false);
  });
});
