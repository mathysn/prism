import exifr from "exifr";
import { type WallTime, wallTimeToDate } from "./zoned-time";

/** EXIF fields kept in `media.exif` for the viewer's info panel (US-18). */
export type ExifSummary = Record<string, string | number>;

export interface PhotoExif {
  /** Shooting date, null when the file has none (or a nonsense one). */
  takenAt: Date | null;
  lat: number | null;
  lng: number | null;
  /** Null when the file has no EXIF worth keeping. */
  exif: ExifSummary | null;
}

const NO_EXIF: PhotoExif = { takenAt: null, lat: null, lng: null, exif: null };

/** Tags copied as is: camera, lens, exposure, dates. Maker notes and thumbnails stay out. */
const KEPT_TAGS = [
  "Make",
  "Model",
  "LensMake",
  "LensModel",
  "Software",
  "Orientation",
  "FNumber",
  "ExposureTime",
  "ISO",
  "FocalLength",
  "FocalLengthIn35mmFormat",
  "Flash",
  "DateTimeOriginal",
  "OffsetTimeOriginal",
] as const;

const PARSE_OPTIONS = {
  tiff: true,
  exif: true,
  gps: true,
  ifd1: false,
  interop: false,
  makerNote: false,
  userComment: false,
  xmp: false,
  icc: false,
  iptc: false,
  jfif: false,
  ihdr: false,
  // Raw values: dates stay "YYYY:MM:DD HH:MM:SS" strings, read below.
  reviveValues: false,
  translateValues: false,
  mergeOutput: true,
};

const EXIF_HEADER = Buffer.from("Exif\0\0", "latin1");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** EXIF strings are often padded with NULs, which jsonb refuses. */
function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned === "" ? undefined : cleaned;
}

function cleanNumber(value: unknown): number | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === "number" && Number.isFinite(first) ? first : undefined;
}

/** A plausible shooting date: from 1826 (first photograph) to tomorrow. */
function isPlausible(date: Date, now: Date): boolean {
  const time = date.getTime();
  return (
    Number.isFinite(time) &&
    date.getUTCFullYear() >= 1826 &&
    time <= now.getTime() + 24 * 3600 * 1000
  );
}

const EXIF_DATE = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const EXIF_OFFSET = /^([+-])(\d{2}):(\d{2})$/;

/**
 * Instant of an EXIF date (`2024:07:14 18:32:05`). With its offset
 * (`OffsetTimeOriginal`, EXIF 2.31) the date is exact; without, it is read
 * as a wall-clock time in `timeZone`, where the photos are usually taken.
 */
export function exifDateToDate(
  raw: string,
  input: { subSeconds?: string | undefined; offset?: string | undefined; timeZone: string },
  now = new Date(),
): Date | null {
  const match = EXIF_DATE.exec(raw.trim());
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    return null;
  }
  const digits = /^\d+/.exec(input.subSeconds ?? "")?.[0] ?? "";
  const millisecond = digits === "" ? 0 : Math.round(Number(`0.${digits}`) * 1000) % 1000;
  const time: WallTime = { year, month, day, hour, minute, second, millisecond };

  // Reject 2024:02:31 and the like instead of letting Date roll them over.
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    return null;
  }

  const offset = EXIF_OFFSET.exec(input.offset?.trim() ?? "");
  let date: Date;
  if (offset) {
    const sign = offset[1] === "-" ? -1 : 1;
    const offsetMs = sign * (Number(offset[2]) * 60 + Number(offset[3])) * 60_000;
    date = new Date(Date.UTC(year, month - 1, day, hour, minute, second, millisecond) - offsetMs);
  } else {
    date = wallTimeToDate(time, input.timeZone);
  }
  return isPlausible(date, now) ? date : null;
}

function readCoordinates(tags: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = cleanNumber(tags.latitude);
  const lng = cleanNumber(tags.longitude);
  if (lat === undefined || lng === undefined) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  // 0, 0 is what a GPS without a fix writes, not a photo in the Gulf of Guinea.
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

function summarize(tags: Record<string, unknown>): ExifSummary | null {
  const summary: ExifSummary = {};
  for (const tag of KEPT_TAGS) {
    const value = cleanString(tags[tag]) ?? cleanNumber(tags[tag]);
    if (value !== undefined) summary[tag] = value;
  }
  return Object.keys(summary).length > 0 ? summary : null;
}

async function parseTags(tiff: Buffer): Promise<Record<string, unknown> | null> {
  try {
    const tags: unknown = await exifr.parse(tiff, PARSE_OPTIONS);
    return isRecord(tags) ? tags : null;
  } catch {
    return null;
  }
}

/**
 * Reads the EXIF block of a photo (as sharp extracts it, `Exif\0\0` + TIFF,
 * the same for JPEG, PNG, WebP and HEIC): shooting date, GPS position and the
 * tags shown in the viewer. A broken block counts as no EXIF: the photo is
 * still processed.
 */
export async function readExif(
  block: Buffer | undefined,
  timeZone: string,
  now = new Date(),
): Promise<PhotoExif> {
  if (!block || block.length === 0) return NO_EXIF;
  const tiff = block.subarray(0, EXIF_HEADER.length).equals(EXIF_HEADER)
    ? block.subarray(EXIF_HEADER.length)
    : block;
  const tags = await parseTags(tiff);
  if (!tags) return NO_EXIF;

  const read = (date: string, subSeconds: string, offset: string) => {
    const raw = cleanString(tags[date]);
    if (raw === undefined) return null;
    return exifDateToDate(
      raw,
      {
        subSeconds: cleanString(tags[subSeconds]) ?? cleanNumber(tags[subSeconds])?.toString(),
        offset: cleanString(tags[offset]),
        timeZone,
      },
      now,
    );
  };
  // When the shutter was pressed, else when the file was written by the camera.
  const takenAt =
    read("DateTimeOriginal", "SubSecTimeOriginal", "OffsetTimeOriginal") ??
    read("CreateDate", "SubSecTimeDigitized", "OffsetTimeDigitized");
  const coordinates = readCoordinates(tags);
  return {
    takenAt,
    lat: coordinates?.lat ?? null,
    lng: coordinates?.lng ?? null,
    exif: summarize(tags),
  };
}
