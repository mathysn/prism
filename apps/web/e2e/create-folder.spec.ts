import { type Page, expect, test } from "@playwright/test";
import { mockApi, tree } from "./mock-api";

const grid = (page: Page) => page.getByRole("list", { name: /^Sous-dossiers de / });
const cards = (page: Page) => grid(page).locator("[data-grid-item]");

/** Opens Nouveau dossier the way each layout offers it. */
async function openNewFolder(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("button", { name: "Actions du dossier" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Nouveau dossier" }).click();
  } else {
    await page.getByRole("button", { name: /^Nouveau dossier/ }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Nouveau dossier" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("creates a sub-folder that appears at once, in natural order", async ({ page, isMobile }) => {
  const api = await mockApi(page, { signedIn: true, createDelayMs: 600 });
  await page.goto(`/f/${tree.japon.id}`);
  await expect(cards(page)).toHaveCount(2);

  const dialog = await openNewFolder(page, isMobile);
  await expect(dialog).toContainText("Dans Vacances › 2025 › Japon, printemps des cerisiers");
  const field = dialog.getByLabel("Nom");
  await expect(field).toBeFocused();
  await field.fill("  Nara ");
  await field.press("Enter");

  // Optimistic: the dialog is gone and the card is there before the API answers.
  await expect(dialog).toBeHidden();
  await expect(grid(page).getByLabel("Nara, création en cours")).toBeVisible();
  await expect(cards(page)).toHaveText([/^Kyoto/, /^Nara/, /^Osaka et la baie/]);
  // Then it becomes a real folder, which opens.
  const nara = grid(page).getByRole("link", { name: /^Nara,/ });
  await expect(nara).toBeVisible();
  expect(api.createRequests()).toEqual([{ parentId: tree.japon.id, name: "Nara" }]);
  await nara.click();
  await expect(page).toHaveTitle("Nara · Prism");
});

test("Escape and Annuler cancel without creating anything", async ({ page, isMobile }) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.japon.id}`);
  let dialog = await openNewFolder(page, isMobile);
  await dialog.getByLabel("Nom").fill("Nara");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  dialog = await openNewFolder(page, isMobile);
  // Opened again: the field starts empty.
  await expect(dialog.getByLabel("Nom")).toHaveValue("");
  await dialog.getByRole("button", { name: /^Annuler/ }).click();
  await expect(dialog).toBeHidden();
  await expect(cards(page)).toHaveCount(2);
  expect(api.createRequests()).toEqual([]);
});

test("a name refused by the rules or already here is explained in the field", async ({
  page,
  isMobile,
}) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.japon.id}`);
  const dialog = await openNewFolder(page, isMobile);
  const field = dialog.getByLabel("Nom");
  await expect(dialog).toContainText("Le nom doit être unique dans ce dossier.");

  await field.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText("Le nom ne peut pas être vide.");
  await expect(field).toHaveAttribute("aria-invalid", "true");

  await field.fill("Kyoto");
  // Typing clears the message; it comes back on submit only.
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Créer/ }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Un dossier « Kyoto » existe déjà dans Japon, printemps des cerisiers.",
  );
  await expect(dialog).toBeVisible();
  expect(api.createRequests()).toEqual([]);
});

test("a refusal from the server takes the folder back with a toast", async ({ page, isMobile }) => {
  const api = await mockApi(page, { signedIn: true, createDelayMs: 400 });
  api.takeNameElsewhere("Nara");
  await page.goto(`/f/${tree.japon.id}`);
  const dialog = await openNewFolder(page, isMobile);
  await dialog.getByLabel("Nom").fill("Nara");
  await dialog.getByLabel("Nom").press("Enter");

  await expect(grid(page).getByLabel("Nara, création en cours")).toBeVisible();
  const toast = page.getByRole("alert").filter({ hasText: "Impossible de créer « Nara »" });
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("Un dossier « Nara » existe déjà ici.");
  await expect(cards(page)).toHaveText([/^Kyoto/, /^Osaka et la baie/]);

  // Network down: same, with the reason.
  api.setCreateDown(true);
  await openNewFolder(page, isMobile);
  await page.getByRole("dialog").getByLabel("Nom").fill("Hiroshima");
  await page.getByRole("dialog").getByLabel("Nom").press("Enter");
  const offline = page.getByRole("alert").filter({ hasText: "Impossible de créer « Hiroshima »" });
  await expect(offline).toContainText("Le serveur ne répond pas.");
  await expect(cards(page)).toHaveCount(2);

  // The newest toast is in front; Fermer dismisses it.
  await offline.getByRole("button", { name: "Fermer" }).click();
  await expect(offline).toBeHidden();
});

test("the empty state creates the first folder", async ({ page }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.osaka.id}`);
  const empty = page.getByRole("region", { name: "Ce dossier est vide" });
  await empty.getByRole("button", { name: "Nouveau dossier" }).click();
  const dialog = page.getByRole("dialog", { name: "Nouveau dossier" });
  await dialog.getByLabel("Nom").fill("Dotonbori");
  await dialog.getByLabel("Nom").press("Enter");
  await expect(empty).toBeHidden();
  await expect(grid(page).getByRole("link", { name: /^Dotonbori,/ })).toBeVisible();
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "keyboard layout");

  test("N opens Nouveau dossier, but not while typing or in a menu", async ({ page }) => {
    await mockApi(page, { signedIn: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(cards(page)).toHaveCount(4);
    await expect(page.getByRole("button", { name: /^Nouveau dossier/ })).toContainText("N");

    await page.keyboard.press("n");
    const dialog = page.getByRole("dialog", { name: "Nouveau dossier" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Dans Mes photos");
    // In the field, N is a letter.
    await page.keyboard.type("Noël");
    await expect(dialog.getByLabel("Nom")).toHaveValue("Noël");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(cards(page)).toHaveText([/^2/, /^10/, /^Famille/, /^Noël/, /^Vacances/]);

    // With a modifier, or with the account menu open, nothing happens.
    await page.keyboard.press("Control+n").catch(() => undefined);
    await page.getByRole("button", { name: "Compte de Mathys Nourry" }).click();
    await page.keyboard.press("n");
    await expect(dialog).toBeHidden();
  });
});
