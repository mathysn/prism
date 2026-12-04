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
