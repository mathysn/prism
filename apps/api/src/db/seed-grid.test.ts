import { media, mediaVariants } from "@prism/db";
import { createTestDb } from "@prism/db/testing";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUserAccount } from "../auth/create-user";
import { GRID_THUMB_COUNT, gridThumbKey, gridThumbPng, seedGrid } from "./seed-grid";

describe("seedGrid", () => {
  it("fills a folder of ready media with thumbnails, once", async () => {
    const { db } = await createTestDb();
    await createUserAccount(db, { email: "alice@exemple.fr", password: "correct horse battery" });
    const result = await seedGrid(db, { email: "alice@exemple.fr", count: 30 });
    if (!result) throw new Error("not seeded");
    expect(result.created).toBe(true);

    const rows = await db.select().from(media).where(eq(media.folderId, result.folder.id));
    expect(rows).toHaveLength(30);
    expect(rows.every((row) => row.status === "ready" && row.blurhash !== null)).toBe(true);
    const videos = rows.filter((row) => row.type === "video");
    expect(videos.map((row) => row.filename).sort()).toEqual([
      "VID_00006.mp4",
      "VID_00018.mp4",
      "VID_00030.mp4",
    ]);
    expect(videos.every((row) => row.durationS !== null)).toBe(true);
    const thumbs = await db.select().from(mediaVariants);
    expect(thumbs).toHaveLength(30);
    expect(new Set(thumbs.map((thumb) => thumb.s3Key)).size).toBe(GRID_THUMB_COUNT);

    expect(await seedGrid(db, { email: "alice@exemple.fr", count: 30 })).toMatchObject({
      created: false,
    });
    expect(await db.select().from(media)).toHaveLength(30);
    expect(await seedGrid(db, { email: "nobody@exemple.fr", count: 30 })).toBeNull();
  });

  it("draws a PNG per thumbnail key", () => {
    const png = gridThumbPng(3);
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(400);
    expect(gridThumbKey(3)).toBe("seed-grid/thumb-03");
  });
});
