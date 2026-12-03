import { type Page, expect, test } from "@playwright/test";
import { mockApi, tree } from "./mock-api";

const grid = (page: Page) => page.getByRole("list", { name: /^Sous-dossiers de / });
const cards = (page: Page) => grid(page).locator("[data-grid-item]");
const card = (page: Page, name: string) =>
  grid(page).getByRole("link", { name: new RegExp(`^${name},`) });
const renameDialog = (page: Page) => page.getByRole("dialog", { name: "Renommer le dossier" });

/** Opens Renommer from the card's "more" button: a menu on desktop, a Sheet on mobile. */
async function renameFromMoreButton(page: Page, name: string, isMobile: boolean) {
  await card(page, name).hover();
  await page.getByRole("button", { name: `Actions de ${name}` }).click();
  if (isMobile) {
    await page.getByRole("dialog", { name }).getByRole("button", { name: "Renommer" }).click();
  } else {
    await page.getByRole("menuitem", { name: /^Renommer/ }).click();
  }
  await expect(renameDialog(page)).toBeVisible();
  return renameDialog(page);
}

test("renames a sub-folder from its menu: new name at once, in natural order", async ({
  page,
  isMobile,
}) => {
  const api = await mockApi(page, { signedIn: true, renameDelayMs: 600 });
  await page.goto("/");
  await expect(cards(page)).toHaveText([/^2/, /^10/, /^Famille/, /^Vacances/]);

  const dialog = await renameFromMoreButton(page, "Famille", isMobile);
  await expect(dialog).toContainText("Dans Mes photos");
  const field = dialog.getByLabel("Nom");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Famille");
  // The whole name is selected: typing replaces it.
  await page.keyboard.type("Amis");
  await expect(field).toHaveValue("Amis");
  await field.press("Enter");

  // Optimistic: renamed and moved before the API answers.
  await expect(dialog).toBeHidden();
  await expect(cards(page)).toHaveText([/^2/, /^10/, /^Amis/, /^Vacances/]);
  await expect.poll(() => api.renameRequests()).toEqual([{ id: tree.famille.id, name: "Amis" }]);
  await card(page, "Amis").click();
  await expect(page).toHaveTitle("Amis · Prism");
});

test("same rules as the creation, explained in the field", async ({ page, isMobile }) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.japon.id}`);
  const dialog = await renameFromMoreButton(page, "Kyoto", isMobile);
  await expect(dialog).toContainText("Dans Vacances › 2025 › Japon, printemps des cerisiers");
  const field = dialog.getByLabel("Nom");

  await field.fill("  ");
  await field.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText("Le nom ne peut pas être vide.");
  await field.fill("Kyoto/Uji");
  await field.press("Enter");
  await expect(dialog.getByRole("alert")).toHaveText("Le nom ne peut pas contenir de « / ».");
  await field.fill("Osaka et la baie");
  await dialog.getByRole("button", { name: /^Renommer/ }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Un dossier « Osaka et la baie » existe déjà dans Japon, printemps des cerisiers.",
  );

  // The same name again: nothing to send.
  await field.fill(" Kyoto ");
  await field.press("Enter");
  await expect(dialog).toBeHidden();
  expect(api.renameRequests()).toEqual([]);
});

test("a refusal from the server puts the old name back with a toast", async ({
  page,
  isMobile,
}) => {
  const api = await mockApi(page, { signedIn: true, renameDelayMs: 400 });
  api.takeNameElsewhere("Uji");
  await page.goto(`/f/${tree.japon.id}`);
  const dialog = await renameFromMoreButton(page, "Kyoto", isMobile);
  await dialog.getByLabel("Nom").fill("Uji");
  await dialog.getByLabel("Nom").press("Enter");

  await expect(card(page, "Uji")).toBeVisible();
  const toast = page.getByRole("alert").filter({ hasText: "Impossible de renommer « Kyoto »" });
  await expect(toast).toContainText("Un dossier « Uji » existe déjà ici.");
  await expect(cards(page)).toHaveText([/^Kyoto/, /^Osaka et la baie/]);
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "mouse and keyboard");

  test("right click opens the menu; F2 renames the focused card", async ({ page }) => {
    const api = await mockApi(page, { signedIn: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    await card(page, "Vacances").click({ button: "right" });
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: /^Renommer/ })).toContainText("F2");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    // Keyboard: Tab into the grid, arrows to Vacances, F2.
    await card(page, "2").focus();
    await page.keyboard.press("End");
    await expect(card(page, "Vacances")).toBeFocused();
    await page.keyboard.press("F2");
    const dialog = renameDialog(page);
    await expect(dialog.getByLabel("Nom")).toHaveValue("Vacances");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(card(page, "Vacances")).toBeFocused();
    expect(api.renameRequests()).toEqual([]);

    // Renamed: it moves, and keeps the focus.
    await page.keyboard.press("F2");
    await page.keyboard.type("Aventures");
    await page.keyboard.press("Enter");
    await expect(cards(page)).toHaveText([/^2/, /^10/, /^Aventures/, /^Famille/]);
    await expect(card(page, "Aventures")).toBeFocused();

    // The pages below show the new name in their breadcrumb.
    await page.goto(`/f/${tree.japon.id}`);
    const breadcrumb = page.getByRole("navigation", { name: "Fil d'Ariane" });
    await expect(breadcrumb).toContainText("Aventures");
  });
});

test.describe("mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile top bar");

  test("the folder's actions rename the page's folder, not the root", async ({ page }) => {
    const api = await mockApi(page, { signedIn: true });
    await page.goto("/");
    await page.getByRole("button", { name: "Actions du dossier" }).click();
    const rootActions = page.getByRole("dialog", { name: "Mes photos" });
    await expect(rootActions.getByRole("button", { name: "Nouveau dossier" })).toBeVisible();
    await expect(rootActions.getByRole("button", { name: "Renommer" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.goto(`/f/${tree.kyoto.id}`);
    await page.getByRole("button", { name: "Actions du dossier" }).click();
    await page
      .getByRole("dialog", { name: "Kyoto" })
      .getByRole("button", { name: "Renommer" })
      .click();
    const dialog = renameDialog(page);
    await expect(dialog).toContainText("Dans Vacances › 2025 › Japon, printemps des cerisiers");
    await dialog.getByLabel("Nom").fill("Kyoto et Nara");
    await dialog.getByLabel("Nom").press("Enter");
    await expect(page).toHaveTitle("Kyoto et Nara · Prism");
    expect(api.renameRequests()).toEqual([{ id: tree.kyoto.id, name: "Kyoto et Nara" }]);
  });
});
