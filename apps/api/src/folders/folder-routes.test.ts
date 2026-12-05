import { type Folder, folders, media, mediaVariants } from "@prism/db";
import {
  type ApiErrorBody,
  type FolderDetail,
  apiErrorSchema,
  folderDetailSchema,
  folderSummarySchema,
} from "@prism/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createFolder, ensureRootFolder } from "../db/folders";
import { createTestApp } from "../testing/test-app";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
let alice: { id: string; cookie: string; root: Folder };

beforeEach(async () => {
  t = await createTestApp();
  const { user, cookie } = await t.createSignedInUser({ email: "alice@exemple.fr" });
  alice = { id: user.id, cookie, root: await ensureRootFolder(t.db, user.id) };
});

function get(path: string, cookie: string | null = alice.cookie) {
  return t.app.request(path, { headers: cookie ? { Cookie: cookie } : {} });
}

async function getDetail(id: string): Promise<FolderDetail> {
  const response = await get(`/folders/${id}`);
  expect(response.status).toBe(200);
  return folderDetailSchema.parse(await response.json());
}

function mkdir(parent: Folder, name: string, ownerId = alice.id) {
  return createFolder(t.db, { ownerId, parentId: parent.id, name });
}

async function addMedia(folder: Folder, count: number) {
  for (let i = 0; i < count; i += 1) {
    await t.db.insert(media).values({
      ownerId: folder.ownerId,
      folderId: folder.id,
      type: "photo",
      filename: `IMG_${i}.jpg`,
      sizeBytes: 1024,
      mime: "image/jpeg",
      originalKey: "test/original.jpg",
      sha256: "b".repeat(64),
    });
  }
}

describe("GET /folders/:id", () => {
  it("requires a session", async () => {
    expect((await get("/folders/root", null)).status).toBe(401);
  });

  it("answers `root` with the user's root, created on first use", async () => {
    const { user, cookie } = await t.createSignedInUser({ email: "new@exemple.fr" });
    const response = await get("/folders/root", cookie);
    expect(response.status).toBe(200);
    const detail = folderDetailSchema.parse(await response.json());
    expect(detail.folder).toMatchObject({ parentId: null, childCount: 0, mediaCount: 0 });
    expect(detail.breadcrumb).toEqual([{ id: detail.folder.id, name: detail.folder.name }]);
    expect(detail.children).toEqual([]);
    const roots = await t.db.select().from(folders).where(eq(folders.ownerId, user.id));
    expect(roots.map((root) => root.id)).toEqual([detail.folder.id]);
  });

  it("gives the same root by alias and by id", async () => {
    const byAlias = await getDetail("root");
    const byId = await getDetail(alice.root.id);
    expect(byId).toEqual(byAlias);
  });

  it("returns the folder, its breadcrumb from the root, and its sub-folders", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    const annee = await mkdir(vacances, "2025");
    const japon = await mkdir(annee, "Japon");
    await mkdir(japon, "Kyoto");
    await mkdir(japon, "Tokyo");

    const detail = await getDetail(japon.id);
    expect(detail.folder).toMatchObject({
      id: japon.id,
      parentId: annee.id,
      name: "Japon",
      childCount: 2,
      mediaCount: 0,
    });
    expect(detail.breadcrumb).toEqual([
      { id: alice.root.id, name: alice.root.name },
      { id: vacances.id, name: "Vacances" },
      { id: annee.id, name: "2025" },
      { id: japon.id, name: "Japon" },
    ]);
    expect(detail.children.map((child) => child.name)).toEqual(["Kyoto", "Tokyo"]);
    expect(detail.children.every((child) => child.parentId === japon.id)).toBe(true);
  });

  it("sorts sub-folders in natural order, ignoring case", async () => {
    for (const name of ["10", "2", "1", "Photos 10", "photos 9", "Été", "archives"]) {
      await mkdir(alice.root, name);
    }
    const detail = await getDetail("root");
    expect(detail.children.map((child) => child.name)).toEqual([
      "1",
      "2",
      "10",
      "archives",
      "Été",
      "photos 9",
      "Photos 10",
    ]);
  });

  it("counts the direct sub-folders and media of each card", async () => {
    const famille = await mkdir(alice.root, "Famille");
    const noel = await mkdir(famille, "Noël");
    await mkdir(famille, "Anniversaires");
    await mkdir(noel, "2024");
    await addMedia(famille, 2);
    await addMedia(noel, 3);
    await addMedia(alice.root, 1);

    const root = await getDetail("root");
    expect(root.folder).toMatchObject({ childCount: 1, mediaCount: 1 });
    expect(root.children).toMatchObject([{ name: "Famille", childCount: 2, mediaCount: 2 }]);

    const detail = await getDetail(famille.id);
    expect(detail.children).toMatchObject([
      { name: "Anniversaires", childCount: 0, mediaCount: 0 },
      { name: "Noël", childCount: 1, mediaCount: 3 },
    ]);
  });

  it("never shows another user's folders", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    const secret = await mkdir(bobRoot, "Secret", bob.user.id);
    await mkdir(alice.root, "À moi");

    for (const id of [bobRoot.id, secret.id]) {
      const response = await get(`/folders/${id}`);
      expect(response.status).toBe(404);
      expect(apiErrorSchema.parse(await response.json())).toEqual({
        error: "not_found",
        message: "Ce dossier est introuvable.",
      });
    }
    const bobView = await get("/folders/root", bob.cookie);
    const detail = folderDetailSchema.parse(await bobView.json());
    expect(detail.folder.id).toBe(bobRoot.id);
    expect(detail.children.map((child) => child.name)).toEqual(["Secret"]);
  });

  it.each(["not-a-uuid", "00000000-0000-4000-8000-000000000000", "ROOT"])(
    "answers 404 for an unknown or malformed id %j",
    async (id) => {
      expect((await get(`/folders/${id}`)).status).toBe(404);
    },
  );

  it("does not leak the materialized path", async () => {
    const response = await get("/folders/root");
    const body = (await response.json()) as { folder: Record<string, unknown> };
    expect(body.folder).not.toHaveProperty("path");
    expect(body.folder).not.toHaveProperty("ownerId");
  });
});

describe("POST /folders", () => {
  function post(body: unknown, cookie: string | null = alice.cookie) {
    return t.app.request("/folders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  async function expectError(response: Response, status: number, body: ApiErrorBody) {
    expect(response.status).toBe(status);
    expect(apiErrorSchema.parse(await response.json())).toEqual(body);
  }

  it("requires a session", async () => {
    expect((await post({ parentId: alice.root.id, name: "Vacances" }, null)).status).toBe(401);
  });

  it("creates a sub-folder and answers 201 with it", async () => {
    const response = await post({ parentId: alice.root.id, name: "Vacances" });
    expect(response.status).toBe(201);
    const created = folderSummarySchema.parse(await response.json());
    expect(created).toMatchObject({
      parentId: alice.root.id,
      name: "Vacances",
      childCount: 0,
      mediaCount: 0,
    });

    const [row] = await t.db.select().from(folders).where(eq(folders.id, created.id));
    expect(row).toMatchObject({ ownerId: alice.id, path: `/${alice.root.id}/${created.id}/` });
    const root = await getDetail("root");
    expect(root.folder.childCount).toBe(1);
    expect(root.children.map((child) => child.id)).toEqual([created.id]);
  });

  it("creates at any depth, with the breadcrumb following", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    const response = await post({ parentId: vacances.id, name: "2025" });
    const created = folderSummarySchema.parse(await response.json());
    const detail = await getDetail(created.id);
    expect(detail.breadcrumb.map((item) => item.name)).toEqual([
      alice.root.name,
      "Vacances",
      "2025",
    ]);
  });

  it("stores the normalized name: trimmed, NFC", async () => {
    const response = await post({ parentId: alice.root.id, name: "  Été " });
    expect(response.status).toBe(201);
    expect(folderSummarySchema.parse(await response.json()).name).toBe("Été");
  });

  it.each([
    ["", "Le nom ne peut pas être vide."],
    ["   ", "Le nom ne peut pas être vide."],
    ["a/b", "Le nom ne peut pas contenir de « / »."],
    ["x".repeat(256), "Le nom ne peut pas dépasser 255 caractères."],
    ["tab\there", "Le nom contient un caractère invisible."],
  ])("refuses the name %j with 400 and the shared message", async (name, message) => {
    await expectError(await post({ parentId: alice.root.id, name }), 400, {
      error: "bad_request",
      message,
    });
  });

  it.each([
    ["no JSON", "{oops"],
    ["no name", { parentId: "00000000-0000-4000-8000-000000000000" }],
    ["a name that is not text", { parentId: "00000000-0000-4000-8000-000000000000", name: 42 }],
    ["a malformed parent id", { parentId: "root", name: "Vacances" }],
  ])("answers 400 for %s", async (_label, body) => {
    await expectError(await post(body), 400, {
      error: "bad_request",
      message: "La requête est invalide.",
    });
  });

  it("answers 409 when the parent already has a folder of that name", async () => {
    await mkdir(alice.root, "Tokyo");
    await expectError(await post({ parentId: alice.root.id, name: " Tokyo " }), 409, {
      error: "conflict",
      message: "Un dossier « Tokyo » existe déjà ici.",
    });
    const root = await getDetail("root");
    expect(root.children.map((child) => child.name)).toEqual(["Tokyo"]);
  });

  it("allows the same name in another parent", async () => {
    const kyoto = await mkdir(alice.root, "Kyoto");
    await mkdir(alice.root, "Photos");
    expect((await post({ parentId: kyoto.id, name: "Photos" })).status).toBe(201);
  });

  it("answers 404 for a parent that is unknown or another user's, and creates nothing", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    for (const parentId of [bobRoot.id, "00000000-0000-4000-8000-000000000000"]) {
      await expectError(await post({ parentId, name: "Intrus" }), 404, {
        error: "not_found",
        message: "Ce dossier est introuvable.",
      });
    }
    const bobFolders = await t.db.select().from(folders).where(eq(folders.ownerId, bob.user.id));
    expect(bobFolders.map((folder) => folder.name)).toEqual([bobRoot.name]);
  });
});

describe("PATCH /folders/:id", () => {
  function patch(id: string, body: unknown, cookie: string | null = alice.cookie) {
    return t.app.request(`/folders/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  async function expectError(response: Response, status: number, body: ApiErrorBody) {
    expect(response.status).toBe(status);
    expect(apiErrorSchema.parse(await response.json())).toEqual(body);
  }

  async function rowOf(id: string) {
    const [row] = await t.db.select().from(folders).where(eq(folders.id, id));
    if (!row) throw new Error(`No folder ${id}`);
    return row;
  }

  it("requires a session", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    expect((await patch(vacances.id, { name: "Voyages" }, null)).status).toBe(401);
  });

  it("renames the folder and answers 200 with it and its counts", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    await mkdir(vacances, "2025");
    await addMedia(vacances, 2);
    const response = await patch(vacances.id, { name: "  Voyages " });
    expect(response.status).toBe(200);
    const renamed = folderSummarySchema.parse(await response.json());
    expect(renamed).toMatchObject({
      id: vacances.id,
      parentId: alice.root.id,
      name: "Voyages",
      childCount: 1,
      mediaCount: 2,
    });
    expect(Date.parse(renamed.updatedAt)).toBeGreaterThanOrEqual(vacances.updatedAt.getTime());

    const root = await getDetail("root");
    expect(root.children.map((child) => child.name)).toEqual(["Voyages"]);
  });

  it("keeps the paths of the folder and its descendants, and the breadcrumbs follow", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    const annee = await mkdir(vacances, "2025");
    const japon = await mkdir(annee, "Japon");
    const before = await Promise.all([vacances, annee, japon].map((f) => rowOf(f.id)));

    expect((await patch(vacances.id, { name: "Voyages" })).status).toBe(200);

    const after = await Promise.all([vacances, annee, japon].map((f) => rowOf(f.id)));
    expect(after.map((row) => row.path)).toEqual(before.map((row) => row.path));
    expect(after.map((row) => row.parentId)).toEqual(before.map((row) => row.parentId));
    const detail = await getDetail(japon.id);
    expect(detail.breadcrumb.map((item) => item.name)).toEqual([
      alice.root.name,
      "Voyages",
      "2025",
      "Japon",
    ]);
  });

  it("does not change any S3 key of the media inside", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    const japon = await mkdir(vacances, "Japon");
    await addMedia(vacances, 1);
    await addMedia(japon, 2);
    const items = await t.db.select().from(media);
    // Keys as the worker writes them (spec: originals/{owner}/{media}/…, derived/{media}/…).
    await t.db.insert(mediaVariants).values(
      items.flatMap((item) => [
        {
          mediaId: item.id,
          kind: "thumb" as const,
          s3Key: `derived/${item.id}/thumb/400.webp`,
          mime: "image/webp",
        },
        {
          mediaId: item.id,
          kind: "preview_webp" as const,
          s3Key: `derived/${item.id}/preview_webp`,
          mime: "image/webp",
        },
      ]),
    );
    const snapshot = async () => ({
      media: await t.db.select().from(media).orderBy(media.id),
      variants: await t.db
        .select()
        .from(mediaVariants)
        .orderBy(mediaVariants.mediaId, mediaVariants.kind),
    });
    const before = await snapshot();

    expect((await patch(vacances.id, { name: "Voyages" })).status).toBe(200);
    expect((await patch(japon.id, { name: "Kyoto" })).status).toBe(200);

    const after = await snapshot();
    expect(after).toEqual(before);
    expect(after.variants).toHaveLength(6);
  });

  it("allows a change of case only", async () => {
    const photos = await mkdir(alice.root, "photos");
    const response = await patch(photos.id, { name: "Photos" });
    expect(response.status).toBe(200);
    expect(folderSummarySchema.parse(await response.json()).name).toBe("Photos");
  });

  it("answers 200 without a change when the name is the same", async () => {
    const vacances = await mkdir(alice.root, "Vacances");
    const response = await patch(vacances.id, { name: "Vacances" });
    expect(response.status).toBe(200);
    expect((await rowOf(vacances.id)).updatedAt).toEqual(vacances.updatedAt);
  });

  it.each([
    ["", "Le nom ne peut pas être vide."],
    ["   ", "Le nom ne peut pas être vide."],
    ["a/b", "Le nom ne peut pas contenir de « / »."],
    ["x".repeat(256), "Le nom ne peut pas dépasser 255 caractères."],
    ["tab\there", "Le nom contient un caractère invisible."],
  ])("refuses the name %j with 400 and the shared message", async (name, message) => {
    const vacances = await mkdir(alice.root, "Vacances");
    await expectError(await patch(vacances.id, { name }), 400, {
      error: "bad_request",
      message,
    });
    expect((await rowOf(vacances.id)).name).toBe("Vacances");
  });

  it.each([
    ["no JSON", "{oops"],
    ["no name", {}],
    ["a name that is not text", { name: 42 }],
  ])("answers 400 for %s", async (_label, body) => {
    const vacances = await mkdir(alice.root, "Vacances");
    await expectError(await patch(vacances.id, body), 400, {
      error: "bad_request",
      message: "La requête est invalide.",
    });
  });

  it("answers 409 when a sibling already has the name, and keeps the old one", async () => {
    await mkdir(alice.root, "Tokyo");
    const kyoto = await mkdir(alice.root, "Kyoto");
    await expectError(await patch(kyoto.id, { name: " Tokyo " }), 409, {
      error: "conflict",
      message: "Un dossier « Tokyo » existe déjà ici.",
    });
    expect((await rowOf(kyoto.id)).name).toBe("Kyoto");
  });

  it("allows a name used in another parent", async () => {
    const kyoto = await mkdir(alice.root, "Kyoto");
    await mkdir(kyoto, "Photos");
    const autres = await mkdir(alice.root, "Autres");
    expect((await patch(autres.id, { name: "Photos" })).status).toBe(200);
  });

  it("refuses to rename the root, by alias or by id", async () => {
    for (const id of ["root", alice.root.id]) {
      await expectError(await patch(id, { name: "Racine" }), 400, {
        error: "bad_request",
        message: "« Mes photos » ne peut pas être renommé.",
      });
    }
    expect((await rowOf(alice.root.id)).name).toBe(alice.root.name);
  });

  it("answers 404 for a folder that is unknown, malformed or another user's", async () => {
    const bob = await t.createSignedInUser({ email: "bob@exemple.fr" });
    const bobRoot = await ensureRootFolder(t.db, bob.user.id);
    const bobFolder = await mkdir(bobRoot, "Privé", bob.user.id);
    for (const id of [bobFolder.id, "00000000-0000-4000-8000-000000000000", "oops"]) {
      await expectError(await patch(id, { name: "Intrus" }), 404, {
        error: "not_found",
        message: "Ce dossier est introuvable.",
      });
    }
    expect((await rowOf(bobFolder.id)).name).toBe("Privé");
  });
});
