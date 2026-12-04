import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { SERVER_REFUSED_NAME, mockApi, tree } from "./mock-api";

interface TestFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

function file(name: string, mimeType: string, size = 1200): TestFile {
  return { name, mimeType, buffer: Buffer.alloc(size, 7) };
}

/** Picks files with Importer: the button of the empty folder, or the mobile sheet's Fichiers. */
async function importFiles(page: Page, isMobile: boolean, files: TestFile[]) {
  const chooser = page.waitForEvent("filechooser");
  if (isMobile) {
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("button", { name: "Importer" })
      .click();
    const sheet = page.getByRole("dialog", { name: /^Importer dans / });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Fichiers" }).click();
  } else {
    await page.getByRole("banner").getByRole("button", { name: "Importer" }).click();
  }
  await (await chooser).setFiles(files);
}

/** The import's list of files: the floating panel, or the mobile sheet. */
function uploadList(page: Page) {
  return page.getByRole("list", { name: "Fichiers de l'import" });
}

/** Title or figures of the import's header (not the screen reader announcement). */
function summary(page: Page, text: string | RegExp) {
  return page.getByRole("region", { name: "Import en cours" }).getByText(text, { exact: true });
}

function mediaGrid(page: Page, folder: string) {
  return page.getByRole("list", { name: `Photos et vidéos de ${folder}` });
}

test("imports picked files into the folder, then shows their tiles with their status", async ({
  page,
  isMobile,
}) => {
  const api = await mockApi(page, { signedIn: true, holdUploads: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await expect(page.getByText("Ce dossier est vide")).toBeVisible();

  await importFiles(page, isMobile, [
    file("IMG_4821.jpg", "image/jpeg"),
    file("VID_0032.mov", "video/quicktime", 3000),
  ]);

  const list = uploadList(page);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(summary(page, "Import de 2 fichiers")).toBeVisible();
  await expect(summary(page, /^0 \/ 2/)).toBeVisible();

  api.releaseUploads();
  await expect(summary(page, "Import terminé")).toBeVisible();
  await expect(summary(page, "2 envoyés")).toBeVisible();
  await expect(list.getByRole("listitem").filter({ hasText: "Envoyé" })).toHaveCount(2);

  // tus metadata: target folder, name, type and modification date.
  const uploads = api.uploads();
  expect(uploads.map((u) => u.metadata.filename).sort()).toEqual(["IMG_4821.jpg", "VID_0032.mov"]);
  for (const upload of uploads) {
    expect(upload.metadata.folderId).toBe(tree.osaka.id);
    expect(upload.metadata.lastModified).toMatch(/^\d+$/);
    expect(upload.offset).toBe(upload.size);
  }

  if (isMobile) await page.keyboard.press("Escape");
  const grid = mediaGrid(page, "Osaka et la baie");
  await expect(grid.getByRole("listitem")).toHaveCount(2);
  await expect(grid.getByRole("listitem").filter({ hasText: "IMG_4821.jpg" })).toContainText(
    "En attente",
  );
  await expect(page.getByText("Ce dossier est vide")).toBeHidden();

  // Closing the finished import empties the list.
  if (isMobile) {
    await page.getByRole("button", { name: /^Import : 2 \/ 2/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Vider" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^Import :/ })).toBeHidden();
  } else {
    await page.getByRole("button", { name: "Fermer le panneau d'import" }).click();
    await expect(page.getByRole("region", { name: "Import en cours" })).toBeHidden();
  }
});

test("refuses formats outside the list and empty files before sending them", async ({
  page,
  isMobile,
}) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, [
    file("billets-train.pdf", "application/pdf"),
    file("vide.jpg", "image/jpeg", 0),
    file("IMG_0001.HEIC", ""),
  ]);

  const list = uploadList(page);
  await expect(list.getByRole("listitem").filter({ hasText: "billets-train.pdf" })).toContainText(
    "Format refusé",
  );
  await expect(list.getByRole("listitem").filter({ hasText: "vide.jpg" })).toContainText(
    "Fichier vide",
  );
  // HEIC without a type is recognized by its extension and sent.
  await expect(list.getByRole("listitem").filter({ hasText: "IMG_0001.HEIC" })).toContainText(
    "Envoyé",
  );
  expect(api.uploads().map((u) => u.metadata.filename)).toEqual(["IMG_0001.HEIC"]);
  await expect(summary(page, "1 envoyé · 2 refusés")).toBeVisible();

  // A refused file can be taken off the list.
  await list.getByRole("button", { name: "Retirer billets-train.pdf" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(2);
});

test("shows the server's refusal on the file", async ({ page, isMobile }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, [file(SERVER_REFUSED_NAME, "image/jpeg")]);
  const row = uploadList(page).getByRole("listitem").filter({ hasText: SERVER_REFUSED_NAME });
  await expect(row).toContainText("Format refusé");
  await expect(summary(page, "0 envoyé · 1 en échec")).toBeVisible();
});

test("cancels one file while the others go on", async ({ page, isMobile }) => {
  const api = await mockApi(page, { signedIn: true, holdUploads: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, [
    file("garde.jpg", "image/jpeg"),
    file("annule.jpg", "image/jpeg"),
  ]);

  const list = uploadList(page);
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => api.uploads().length).toBe(2);
  await list.getByRole("button", { name: "Annuler l'envoi de annule.jpg" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  // The server is told to drop what it received (tus DELETE).
  await expect
    .poll(() => api.uploads().find((u) => u.metadata.filename === "annule.jpg")?.terminated)
    .toBe(true);

  api.releaseUploads();
  await expect(summary(page, "Import terminé")).toBeVisible();
  await expect(summary(page, "1 envoyé")).toBeVisible();
  if (isMobile) await page.keyboard.press("Escape");
  await expect(mediaGrid(page, "Osaka et la baie").getByRole("listitem")).toHaveCount(1);
});

test("drops files anywhere on the folder, with a veil naming it", async ({ page, isMobile }) => {
  test.skip(isMobile, "Dropping files from a computer is a desktop gesture");
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.kyoto.id}`);
  await expect(mediaGrid(page, "Kyoto").getByRole("listitem")).toHaveCount(60);

  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(900)], "Fushimi.jpg", { type: "image/jpeg" }));
    return transfer;
  });
  const main = page.locator("main");
  await main.dispatchEvent("dragenter", { dataTransfer: data });
  await main.dispatchEvent("dragover", { dataTransfer: data });
  await expect(page.getByText("Déposer dans « Kyoto »")).toBeVisible();

  await main.dispatchEvent("drop", { dataTransfer: data });
  await expect(page.getByText("Déposer dans « Kyoto »")).toBeHidden();
  await expect(uploadList(page).getByRole("listitem")).toContainText("Envoyé");
  expect(api.uploads()[0]?.metadata).toMatchObject({
    folderId: tree.kyoto.id,
    filename: "Fushimi.jpg",
  });
  // The new media comes first (newest), and the count follows.
  await expect(mediaGrid(page, "Kyoto").getByRole("listitem").first()).toContainText("Fushimi.jpg");
  await expect(page.getByRole("main").getByText("87 éléments")).toBeVisible();
});

test("lists a folder's media page by page", async ({ page }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.kyoto.id}`);
  const grid = mediaGrid(page, "Kyoto");
  await expect(grid.getByRole("listitem")).toHaveCount(60);
  await page.getByRole("button", { name: "Afficher plus" }).click();
  await expect(grid.getByRole("listitem")).toHaveCount(86);
  await expect(page.getByRole("button", { name: "Afficher plus" })).toBeHidden();
});

/** A folder card of the grid on screen, by its name. */
function folderCard(page: Page, name: string) {
  return page
    .getByRole("list", { name: /^Sous-dossiers de / })
    .getByRole("link", { name: new RegExp(`^${name},`) });
}

test("imports a whole folder: its 3 levels and 20 files are recreated, system files skipped", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, "A whole folder is imported from a computer");
  const api = await mockApi(page, { signedIn: true });

  // On disk: Voyage/ with 3 levels of folders and 20 photos and videos…
  const photos = [
    "IMG_0001.jpg",
    "IMG_0002.jpg",
    "IMG_0003.jpg",
    "Japon/IMG_0101.jpg",
    "Japon/IMG_0102.jpg",
    "Japon/IMG_0103.heic",
    "Japon/VID_0104.mov",
    "Japon/Kyoto/IMG_0201.jpg",
    "Japon/Kyoto/IMG_0202.jpg",
    "Japon/Kyoto/IMG_0203.jpg",
    "Japon/Kyoto/VID_0204.mp4",
    "Japon/Kyoto/IMG_0205.png",
    "Japon/Osaka/IMG_0301.jpg",
    "Japon/Osaka/IMG_0302.jpg",
    "Italie/IMG_0401.jpg",
    "Italie/IMG_0402.webp",
    "Italie/Rome/IMG_0501.jpg",
    "Italie/Rome/IMG_0502.jpg",
    "Italie/Rome/IMG_0503.gif",
    "Italie/Rome/VID_0504.mkv",
  ];
  // …and the hidden and system files computers leave in folders.
  const system = [
    ".DS_Store",
    "Japon/Thumbs.db",
    "Japon/Kyoto/desktop.ini",
    "Japon/Kyoto/._IMG_0201.jpg",
    "Italie/.cache/IMG_9999.jpg",
  ];
  const root = testInfo.outputPath("Voyage");
  for (const path of [...photos, ...system]) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), Buffer.alloc(900, 7));
  }

  await page.goto(`/f/${tree.osaka.id}`);
  await expect(page.getByText("Ce dossier est vide")).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Plus d'options d'import" }).click();
  await page.getByRole("menuitem", { name: "Un dossier entier" }).click();
  await (await chooser).setFiles(root);

  // The panel lists each file with its path; nothing is refused.
  await expect(summary(page, "Import terminé")).toBeVisible();
  await expect(summary(page, "20 envoyés")).toBeVisible();
  await expect(uploadList(page).getByRole("listitem")).toHaveCount(20);
  await expect(uploadList(page).getByText("Voyage/Japon/Kyoto/IMG_0201.jpg")).toBeVisible();
  expect(
    api
      .uploads()
      .map((upload) => upload.metadata.relativePath)
      .sort(),
  ).toEqual(photos.map((path) => `Voyage/${path}`).sort());

  // The same tree, folder for folder and file for file.
  const folders = new Set<string>();
  for (const path of photos) {
    const parts = `Voyage/${path}`.split("/").slice(0, -1);
    parts.forEach((_, i) => folders.add(`${parts.slice(0, i + 1).join("/")}/`));
  }
  expect(api.treeBelow(tree.osaka.id)).toEqual(
    [...folders, ...photos.map((path) => `Voyage/${path}`)].sort(),
  );

  // And on screen: Osaka et la baie › Voyage › Japon › Kyoto.
  await folderCard(page, "Voyage").click();
  await expect(page.getByRole("heading", { name: "Voyage", level: 1 })).toBeVisible();
  const grid = page.getByRole("list", { name: "Sous-dossiers de Voyage" });
  await expect(grid.getByRole("link")).toHaveText([/^Italie/, /^Japon/]);
  await expect(mediaGrid(page, "Voyage").getByRole("listitem")).toHaveCount(3);
  await folderCard(page, "Japon").click();
  await folderCard(page, "Kyoto").click();
  await expect(mediaGrid(page, "Kyoto").getByRole("listitem")).toHaveCount(5);
});
