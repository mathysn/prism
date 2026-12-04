import { describe, expect, it } from "vitest";
import {
  decodeUploadId,
  encodeUploadId,
  objectName,
  originalKey,
  parseOriginalKey,
} from "./upload-key";

const ids = { ownerId: "user-1", mediaId: "0b9d8f0e-3c39-4a55-9a3f-0d6f1c9b8e21" };

describe("original keys", () => {
  it("are {ownerId}/{mediaId}/{name}", () => {
    expect(originalKey({ ...ids, name: "IMG_4821.HEIC" })).toBe(
      `user-1/${ids.mediaId}/IMG_4821.HEIC`,
    );
  });

  it("keep the name readable but without separators or controls", () => {
    expect(objectName("Été à Kyoto.jpg")).toBe("Été à Kyoto.jpg");
    expect(objectName("Eté.jpg")).toBe("Eté.jpg".normalize("NFC"));
    expect(objectName("../../etc/passwd")).toBe(".._.._etc_passwd");
    expect(objectName("a\\b\u0000c.png")).toBe("a_b_c.png");
    expect(objectName("")).toBe("fichier");
    expect(objectName("..")).toBe("fichier");
  });

  it("bound the name's length and keep its extension", () => {
    const name = objectName(`${"a".repeat(400)}.jpg`);
    expect(Array.from(name)).toHaveLength(255);
    expect(name.endsWith(".jpg")).toBe(true);
  });

  it("parse back, and nothing else does", () => {
    expect(parseOriginalKey(`user-1/${ids.mediaId}/x.jpg`)).toEqual({ ...ids, name: "x.jpg" });
    expect(parseOriginalKey("user-1/x.jpg")).toBeNull();
    expect(parseOriginalKey("a/b/c/d")).toBeNull();
  });
});

describe("upload ids in URLs", () => {
  it("round-trip through base64url, one path segment", () => {
    const key = originalKey({ ...ids, name: "Été (1).jpg" });
    const segment = encodeUploadId(key);
    expect(segment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeUploadId(segment)).toBe(key);
  });

  it("refuse what is not an encoded key", () => {
    expect(decodeUploadId("..")).toBeUndefined();
    expect(decodeUploadId(encodeUploadId("not-a-key"))).toBeUndefined();
  });
});
