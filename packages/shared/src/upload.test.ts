import { describe, expect, it } from "vitest";
import {
  ACCEPTED_FILE_TYPES,
  ACCEPTED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  checkUpload,
  isAcceptedMime,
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
    ).toEqual({ folderId, filename: "a.heic", filetype: "", lastModified: undefined });
  });

  it("refuses a missing folder or name", () => {
    expect(uploadMetadataSchema.safeParse({ filename: "a.jpg" }).success).toBe(false);
    expect(uploadMetadataSchema.safeParse({ folderId, filename: "  " }).success).toBe(false);
    expect(uploadMetadataSchema.safeParse({ folderId, filename: "a".repeat(256) }).success).toBe(
      false,
    );
  });
});

describe("rejection messages", () => {
  it("have a short status and a sentence for each reason", () => {
    expect(uploadRejectionMessages.unsupported_type.short).toBe("Format refusé");
    expect(uploadRejectionMessages.too_large.short).toBe("Trop volumineux");
  });
});
