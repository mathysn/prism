import { utimes, writeFile } from "node:fs/promises";
import { type Page, type TestInfo, expect, test } from "@playwright/test";
import { mockApi, tree } from "./mock-api";

/** Files on disk: their modification date stays the same when picked again. */
async function diskFiles(testInfo: TestInfo, names: string[], size = 1200): Promise<string[]> {
  const date = new Date("2025-04-12T09:30:00Z");
  return await Promise.all(
    names.map(async (name) => {
      const path = testInfo.outputPath(name);
      await writeFile(path, Buffer.alloc(size, 7));
      await utimes(path, date, date);
      return path;
    }),
  );
}

/** Picks files with Importer: the top bar on desktop, the mobile sheet's Fichiers. */
async function importFiles(page: Page, isMobile: boolean, paths: string[]) {
  const chooser = page.waitForEvent("filechooser");
  if (isMobile) {
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("button", { name: "Importer" })
      .click();
    await page
      .getByRole("dialog", { name: /^Importer dans / })
      .getByRole("button", {
        name: "Fichiers",
      })
      .click();
  } else {
    await page.getByRole("banner").getByRole("button", { name: "Importer" }).click();
  }
  await (await chooser).setFiles(paths);
}

/** Title or figures of the import's header. */
function summary(page: Page, text: string | RegExp) {
  return page.getByRole("region", { name: "Import en cours" }).getByText(text, { exact: true });
}

/** The interrupted uploads: in the floating panel, or in the mobile sheet opened by the pill. */
async function interrupted(page: Page, isMobile: boolean, count: number) {
  const label = count > 1 ? `${String(count)} envois interrompus` : "1 envoi interrompu";
  if (isMobile) {
    await page.getByRole("button", { name: `${label}. Reprendre` }).click();
  }
  const section = page.getByRole("region", { name: label });
  await expect(section).toBeVisible();
  return section;
}

test("resumes an upload by itself when the network comes back, without sending its bytes again", async ({
  page,
  isMobile,
}, testInfo) => {
  const api = await mockApi(page, { signedIn: true, cutUploads: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, await diskFiles(testInfo, ["IMG_4821.jpg"]));

  // The connection drops when half of the file has arrived, then the network goes.
  await expect.poll(() => api.uploads()[0]?.offset).toBe(600);
  await page.context().setOffline(true);
  await expect(summary(page, "Connexion perdue")).toBeVisible();
  await expect(summary(page, "0 / 1 · reprise au retour du réseau")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Fichiers de l'import" }).getByText("En attente"),
  ).toBeVisible();

  // Back online: the upload resumes by itself and ends.
  api.setCutUploads(false);
  await page.context().setOffline(false);
  await expect(summary(page, "Import terminé")).toBeVisible();
  await expect(summary(page, "1 envoyé")).toBeVisible();

  // One upload; the server got each byte once: the resume started at 600.
  const uploads = api.uploads();
  expect(uploads).toHaveLength(1);
  const [upload] = uploads;
  expect(upload?.offset).toBe(1200);
  expect(upload?.patches.at(-1)).toEqual({ offset: 600, kept: 600 });
  expect(upload?.patches.reduce((sum, patch) => sum + patch.kept, 0)).toBe(1200);
});

test("waits for a server that stays unreachable, then resumes once it answers again", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, "Same engine on mobile; one run is enough for this slow journey");
  // tus gives up after ~20 s of retries; the import must not.
  test.slow();
  const api = await mockApi(page, { signedIn: true, cutUploads: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, false, await diskFiles(testInfo, ["IMG_4821.jpg"]));
  await expect.poll(() => api.uploads()[0]?.offset).toBe(600);
  api.setUploadsDown(true);
  api.setCutUploads(false);

  await expect(summary(page, "Connexion perdue")).toBeVisible({ timeout: 40_000 });
  api.setUploadsDown(false);
  await expect(summary(page, "Import terminé")).toBeVisible({ timeout: 15_000 });
  const [upload] = api.uploads();
  expect(api.uploads()).toHaveLength(1);
  expect(upload?.patches.at(-1)).toEqual({ offset: 600, kept: 600 });
});

test("offers the unfinished uploads of a closed tab, and resumes the files picked again", async ({
  page,
  isMobile,
}, testInfo) => {
  const api = await mockApi(page, { signedIn: true, cutUploads: true });
  const [first, second, other] = await diskFiles(testInfo, [
    "IMG_0001.jpg",
    "IMG_0002.jpg",
    "autre.jpg",
  ]);
  if (!first || !second || !other) throw new Error("No test files");
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, [first, second]);
  await expect.poll(() => api.uploads().map((upload) => upload.offset)).toEqual([600, 600]);

  // The tab closes in the middle of the import, and opens again on another page.
  await page.goto("/");
  api.setCutUploads(false);
  const section = await interrupted(page, isMobile, 2);
  await expect(section.getByText("2,4 Ko", { exact: true })).toBeVisible();
  const rows = section.getByRole("list", { name: "Fichiers à reprendre" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("IMG_0001.jpg");
  await expect(rows.first()).toContainText("dans Osaka et la baie");

  // The user picks the files again (and one that was not being sent).
  const chooser = page.waitForEvent("filechooser");
  await section.getByRole("button", { name: "Reprendre", exact: true }).click();
  await (await chooser).setFiles([first, second, other]);
  await expect(page.getByText("1 fichier ne correspond à aucun envoi interrompu")).toBeVisible();

  await expect(summary(page, "Import terminé")).toBeVisible();
  await expect(summary(page, "2 envoyés")).toBeVisible();
  await expect(page.getByRole("region", { name: /envois? interrompus?/ })).toBeHidden();

  // No new upload: both went on from where the server stopped, into their folder.
  const uploads = api.uploads();
  expect(uploads).toHaveLength(2);
  for (const upload of uploads) {
    expect(upload.offset).toBe(1200);
    expect(upload.patches.at(-1)).toEqual({ offset: 600, kept: 600 });
    expect(upload.metadata.folderId).toBe(tree.osaka.id);
  }
  expect(api.treeBelow(tree.osaka.id)).toEqual(["IMG_0001.jpg", "IMG_0002.jpg"]);

  // Nothing is offered any more on the next visit.
  await page.reload();
  await expect(page.getByRole("button", { name: "Importer" }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: /envois? interrompus?/ })).toBeHidden();
  await expect(page.getByRole("button", { name: /interrompus?\. Reprendre/ })).toBeHidden();
});

test("forgets an interrupted upload: the server drops its bytes", async ({
  page,
  isMobile,
}, testInfo) => {
  const api = await mockApi(page, { signedIn: true, cutUploads: true });
  await page.goto(`/f/${tree.osaka.id}`);
  await importFiles(page, isMobile, await diskFiles(testInfo, ["IMG_0001.jpg"]));
  await expect.poll(() => api.uploads()[0]?.offset).toBe(600);

  await page.reload();
  const section = await interrupted(page, isMobile, 1);
  await section.getByRole("button", { name: "Oublier l'envoi de IMG_0001.jpg" }).click();
  await expect.poll(() => api.uploads()[0]?.terminated).toBe(true);
  await expect(section).toBeHidden();

  await page.reload();
  await expect(page.getByRole("button", { name: "Importer" }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "1 envoi interrompu" })).toBeHidden();
});
