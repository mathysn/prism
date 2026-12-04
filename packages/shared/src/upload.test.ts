import { describe, expect, it } from "vitest";
import {
  ACCEPTED_FILE_TYPES,
  ACCEPTED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_DEPTH,
  checkUpload,
  isAcceptedMime,
  isIgnoredEntryName,
  isIgnoredUpload,
  mediaTypeOf,
  resolveAcceptedMime,
  uploadMetadataSchema,
  uploadRejectionMessages,
} from "./upload";

describe("accepted formats", () => {
  it("lists the formats of the spec (F3)", () => {
    expect(ACCEPTED_MIME_TYPES).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
      "image/gif",
      "video/mp4",
      "video/quicktime",
      "video/x-matroska",
    ]);
  });

  it("gives Uppy both MIME types and extensions", () => {
    expect(ACCEPTED_FILE_TYPES).toContain("image/heic");
    expect(ACCEPTED_FILE_TYPES).toContain(".heic");
    expect(ACCEPTED_FILE_TYPES).toContain(".mkv");
  });

  it("maps each format to photo or video", () => {
    expect(mediaTypeOf("image/gif")).toBe("photo");
    expect(mediaTypeOf("video/quicktime")).toBe("video");
  });

  it("does not treat object prototype keys as formats", () => {
    expect(isAcceptedMime("toString")).toBe(false);
  });
});

describe("resolveAcceptedMime", () => {
  it("knows the other names browsers give accepted formats", () => {
    expect(resolveAcceptedMime("a.mkv", "video/matroska")).toBe("video/x-matroska");
    expect(resolveAcceptedMime("a.m4v", "video/x-m4v")).toBe("video/mp4");
    expect(resolveAcceptedMime("a.jpg", "image/jpg")).toBe("image/jpeg");
    expect(resolveAcceptedMime("a.jpg", "constructor")).toBeNull();
  });

  it("uses the declared type", () => {
    expect(resolveAcceptedMime("IMG_0001.JPG", "image/jpeg")).toBe("image/jpeg");
  });

  it("ignores case and parameters", () => {
    expect(resolveAcceptedMime("a.mp4", "Video/MP4; codecs=avc1")).toBe("video/mp4");
  });

  it.each([
    ["IMG_0001.HEIC", "image/heic"],
    ["film.mkv", "video/x-matroska"],
    ["clip.MOV", "video/quicktime"],
  ] as const)("falls back to the extension of %s when the type is empty", (name, expected) => {
    expect(resolveAcceptedMime(name, "")).toBe(expected);
    expect(resolveAcceptedMime(name, "application/octet-stream")).toBe(expected);
  });

  it("refuses a declared type that is not accepted, whatever the extension", () => {
    expect(resolveAcceptedMime("photo.jpg", "application/pdf")).toBeNull();
  });

  it.each(["notes.txt", "jpg", ".jpg", "archive"])("refuses %s", (name) => {
    expect(resolveAcceptedMime(name)).toBeNull();
  });
});

describe("checkUpload", () => {
  it("sets the limit at 10 GiB", () => {
    expect(MAX_UPLOAD_BYTES).toBe(10_737_418_240);
  });

  it("accepts a file up to the limit", () => {
    expect(checkUpload({ name: "a.mp4", type: "video/mp4", size: MAX_UPLOAD_BYTES })).toBeNull();
  });

  it("refuses a file above the limit", () => {
    expect(checkUpload({ name: "a.mp4", type: "video/mp4", size: MAX_UPLOAD_BYTES + 1 })).toBe(
      "too_large",
    );
  });

  it("refuses an empty file", () => {
    expect(checkUpload({ name: "a.png", type: "image/png", size: 0 })).toBe("empty");
  });

  it("refuses an unsupported type", () => {
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 10 })).toBe(
      "unsupported_type",
    );
  });
});

describe("uploadMetadataSchema", () => {
  const folderId = "0b9d8f0e-3c39-4a55-9a3f-0d6f1c9b8e21";

  it("reads what Uppy sends", () => {
    expect(
      uploadMetadataSchema.parse({
        folderId,
        filename: " IMG.jpg ",
        filetype: "image/jpeg",
        lastModified: "1744450200000",
        name: "IMG.jpg",
      }),
    ).toEqual({
      folderId,
      filename: "IMG.jpg",
      filetype: "image/jpeg",
      lastModified: 1744450200000,
      directories: [],
    });
  });

  it("takes tus' null for empty values", () => {
    expect(
      uploadMetadataSchema.parse({
        folderId,
        filename: "a.heic",
        filetype: null,
        lastModified: null,
      }),
    ).toEqual({
      folderId,
      filename: "a.heic",
      filetype: "",
      lastModified: undefined,
      directories: [],
    });
  });

  it("refuses a missing folder or name", () => {
    expect(uploadMetadataSchema.safeParse({ filename: "a.jpg" }).success).toBe(false);
    expect(uploadMetadataSchema.safeParse({ folderId, filename: "  " }).success).toBe(false);
    expect(uploadMetadataSchema.safeParse({ folderId, filename: "a".repeat(256) }).success).toBe(
      false,
    );
  });
});

describe("relativePath (whole folders)", () => {
  const folderId = "0b9d8f0e-3c39-4a55-9a3f-0d6f1c9b8e21";
  const parse = (relativePath: string | null) =>
    uploadMetadataSchema.safeParse({ folderId, filename: "IMG.jpg", relativePath });

  it("gives the folders to create, top down, without the file name", () => {
    expect(parse("Japon/Kyoto/IMG.jpg").data?.directories).toEqual(["Japon", "Kyoto"]);
    expect(parse("/Japon/IMG.jpg").data?.directories).toEqual(["Japon"]);
    expect(parse("IMG.jpg").data?.directories).toEqual([]);
    expect(parse(null).data?.directories).toEqual([]);
  });

  it("normalizes folder names like a folder created by hand", () => {
    expect(parse(" Été 2025 /IMG.jpg").data?.directories).toEqual(["Été 2025"]);
    expect(parse("Cafe\u0301/IMG.jpg").data?.directories).toEqual(["Caf\u00e9"]);
  });

  it("refuses hidden or system folders, bad names and too deep paths", () => {
    expect(parse("Japon/.git/IMG.jpg").error?.issues[0]?.message).toBe(
      "Les fichiers cachés et système ne sont pas importés.",
    );
    expect(parse("../IMG.jpg").success).toBe(false);
    expect(parse("A/ /IMG.jpg").error?.issues[0]?.message).toBe(
      "Dossier «   » : Le nom ne peut pas être vide.",
    );
    expect(parse(`${"a".repeat(256)}/IMG.jpg`).success).toBe(false);
    const deep = Array.from({ length: MAX_UPLOAD_DEPTH }, (_, i) => `d${String(i)}`).join("/");
    expect(parse(`${deep}/IMG.jpg`).success).toBe(true);
    expect(parse(`${deep}/one-more/IMG.jpg`).success).toBe(false);
  });

  it("refuses a hidden file", () => {
    expect(uploadMetadataSchema.safeParse({ folderId, filename: "._IMG.jpg" }).success).toBe(false);
  });
});

describe("ignored files", () => {
  it("skips hidden and system entries, without case", () => {
    for (const name of [".DS_Store", "._IMG_0001.jpg", "Thumbs.db", "desktop.ini", "DESKTOP.INI"]) {
      expect(isIgnoredEntryName(name)).toBe(true);
    }
    expect(isIgnoredEntryName("IMG_0001.jpg")).toBe(false);
    expect(isIgnoredEntryName("Thumbs.db.jpg")).toBe(false);
  });

  it("skips a file inside a hidden or system folder", () => {
    expect(isIgnoredUpload({ name: "a.jpg", relativePath: "Japon/__MACOSX/a.jpg" })).toBe(true);
    expect(isIgnoredUpload({ name: "a.jpg", relativePath: "Japon/Kyoto/a.jpg" })).toBe(false);
    expect(isIgnoredUpload({ name: ".DS_Store", relativePath: null })).toBe(true);
  });
});

describe("rejection messages", () => {
  it("have a short status and a sentence for each reason", () => {
    expect(uploadRejectionMessages.unsupported_type.short).toBe("Format refusé");
    expect(uploadRejectionMessages.too_large.short).toBe("Trop volumineux");
  });
});
