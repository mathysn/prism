import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { exifDateToDate, readExif } from "./exif";
import { fixture } from "./testing/fixtures";

const PARIS = { timeZone: "Europe/Paris" };
const NOW = new Date("2026-12-05T12:00:00Z");

async function exifBlockOf(path: string) {
  return (await sharp(path).metadata()).exif;
}

describe("exifDateToDate", () => {
  it("uses the offset written by the camera", () => {
    expect(
      exifDateToDate("2024:07:14 18:32:05", { ...PARIS, offset: "-04:00" }, NOW)?.toISOString(),
    ).toBe("2024-07-14T22:32:05.000Z");
  });

  it("reads a date without offset in the configured time zone", () => {
    expect(exifDateToDate("2024:07:14 18:32:05", PARIS, NOW)?.toISOString()).toBe(
      "2024-07-14T16:32:05.000Z",
    );
    expect(exifDateToDate("2025:01:05 09:00:00", { timeZone: "UTC" }, NOW)?.toISOString()).toBe(
      "2025-01-05T09:00:00.000Z",
    );
  });

  it("keeps the fractions of a second", () => {
    expect(
      exifDateToDate("2024:07:14 18:32:05", { ...PARIS, subSeconds: "07" }, NOW)?.toISOString(),
    ).toBe("2024-07-14T16:32:05.070Z");
  });

  it("rejects blank, impossible and future dates", () => {
    expect(exifDateToDate("0000:00:00 00:00:00", PARIS, NOW)).toBeNull();
    expect(exifDateToDate("    :  :     :  :  ", PARIS, NOW)).toBeNull();
    expect(exifDateToDate("2024:02:31 10:00:00", PARIS, NOW)).toBeNull();
    expect(exifDateToDate("2030:01:01 10:00:00", PARIS, NOW)).toBeNull();
  });
});

describe("readExif", () => {
  it("reads the date, the position and the camera of a JPEG", async () => {
    const exif = await readExif(await exifBlockOf(fixture("rotated.jpg")), "Europe/Paris", NOW);
    expect(exif.takenAt?.toISOString()).toBe("2024-07-14T16:32:05.250Z");
    expect(exif.lat).toBeCloseTo(48.8584, 4);
    expect(exif.lng).toBeCloseTo(2.2945, 4);
    expect(exif.exif).toEqual({
      Make: "Canon",
      Model: "EOS R6",
      LensModel: "RF35mm F1.8 MACRO IS STM",
      Orientation: 6,
      FNumber: 2.8,
      ExposureTime: 0.004,
      ISO: 200,
      FocalLength: 35,
      DateTimeOriginal: "2024:07:14 18:32:05",
      OffsetTimeOriginal: "+02:00",
    });
  });

  it("reads the EXIF of a HEIC (date without offset)", async () => {
    const exif = await readExif(await exifBlockOf(fixture("photo.heic")), "Europe/Paris", NOW);
    expect(exif.takenAt?.toISOString()).toBe("2025-03-02T08:15:00.000Z");
    expect(exif.exif).toMatchObject({ Make: "Apple", Model: "iPhone 15" });
    expect(exif.lat).toBeNull();
  });

  it("gives nothing for a file without EXIF or a broken block", async () => {
    const empty = { takenAt: null, lat: null, lng: null, exif: null };
    expect(await readExif(await exifBlockOf(fixture("no-exif.png")), "Europe/Paris")).toEqual(
      empty,
    );
    expect(await readExif(Buffer.from("Exif\0\0garbage"), "Europe/Paris")).toEqual(empty);
  });
});
