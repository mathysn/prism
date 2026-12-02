import { type Page, expect, test } from "@playwright/test";
import { mockApi, tree } from "./mock-api";

const crumbsOf = (page: Page) =>
  page.getByRole("navigation", { name: "Fil d'Ariane" }).filter({ visible: true });
const card = (page: Page, name: string) =>
  page
    .getByRole("list", { name: /^Sous-dossiers de / })
    .getByRole("link", { name: new RegExp(`^${name},`) });

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  await mockApi(page, { signedIn: true });
});

test("the root lists its sub-folders in natural order", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Mes photos · Prism");
  const grid = page.getByRole("list", { name: "Sous-dossiers de Mes photos" });
  await expect(grid.getByRole("link")).toHaveText([
    /^2\s*12 éléments$/,
    /^10\s*Vide$/,
    /^Famille\s*3 éléments$/,
    /^Vacances\s*1 dossier$/,
  ]);
  await expect(page.getByRole("heading", { name: /^Dossiers/ })).toBeVisible();
});

test("the address follows the folder, and history walks back and forth", async ({ page }) => {
  await page.goto("/");
  await card(page, "Vacances").click();
  await expect(page).toHaveURL(`/f/${tree.vacances.id}`);
  await card(page, "2025").click();
  await expect(page).toHaveURL(`/f/${tree.annee.id}`);
  await card(page, "Japon, printemps des cerisiers").click();
  await expect(page).toHaveURL(`/f/${tree.japon.id}`);
  await expect(page).toHaveTitle("Japon, printemps des cerisiers · Prism");
  // Sub-folders come before the media.
  const sections = page.locator("main section h2");
  await expect(sections).toHaveText([/^Dossiers\s*2$/, /^Photos et vidéos\s*248$/]);

  await page.goBack();
  await expect(page).toHaveURL(`/f/${tree.annee.id}`);
  await expect(card(page, "Japon, printemps des cerisiers")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`/f/${tree.vacances.id}`);
  await page.goForward();
  await expect(page).toHaveURL(`/f/${tree.annee.id}`);
  await expect(page).toHaveTitle("2025 · Prism");
});

test("a direct link opens the right folder", async ({ page }) => {
  await page.goto(`/f/${tree.kyoto.id}`);
  await expect(page).toHaveTitle("Kyoto · Prism");
  await expect(page.getByText("86 éléments").first()).toBeAttached();
  await page.reload();
  await expect(page).toHaveTitle("Kyoto · Prism");
});

test("the root has a single address", async ({ page }) => {
  await page.goto(`/f/${tree.root.id}`);
  await expect(page).toHaveURL("/");
  await expect(card(page, "Vacances")).toBeVisible();
});

test("an empty folder says so and offers Importer and Nouveau dossier", async ({ page }) => {
  await page.goto(`/f/${tree.osaka.id}`);
  const empty = page.getByRole("region", { name: "Ce dossier est vide" });
  await expect(empty).toBeVisible();
  await expect(empty.getByRole("button", { name: "Importer" })).toBeVisible();
  await expect(empty.getByRole("button", { name: "Nouveau dossier" })).toBeVisible();
});

test("an unknown folder leads back to Mes photos", async ({ page }) => {
  await page.goto("/f/00000000-0000-4000-8000-00000000dead");
  await expect(page.getByRole("heading", { name: "Ce dossier est introuvable" })).toBeVisible();
  await page.getByRole("link", { name: "Retour à mes photos", exact: true }).click();
  await expect(page).toHaveURL("/");
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "pointer layout");

  test("every breadcrumb level is a link", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/f/${tree.kyoto.id}`);
    const crumbs = crumbsOf(page);
    await expect(crumbs.getByRole("link")).toHaveText([
      "Mes photos",
      "Vacances",
      "2025",
      "Japon, printemps des cerisiers",
    ]);
    await expect(crumbs.getByRole("button")).toHaveCount(0);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Kyoto");
    await crumbs.getByRole("link", { name: "2025" }).click();
    await expect(page).toHaveURL(`/f/${tree.annee.id}`);
    await crumbsOf(page).getByRole("link", { name: "Mes photos" }).click();
    await expect(page).toHaveURL("/");
  });

  test("a path too long for the bar collapses in the middle behind a menu", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto(`/f/${tree.osaka.id}`);
    const crumbs = crumbsOf(page);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Osaka et la baie");
    await expect(crumbs.getByRole("link", { name: "Mes photos" })).toBeVisible();
    const more = crumbs.getByRole("button", { name: /dossiers? masqués?/ });
    await expect(more).toBeVisible();
    await more.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Vacances" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Vacances" }).click();
    await expect(page).toHaveURL(`/f/${tree.vacances.id}`);
    // Enough room again: every level is back.
    await expect(crumbsOf(page).getByRole("button")).toHaveCount(0);

    await page.goto(`/f/${tree.osaka.id}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(crumbsOf(page).getByRole("button")).toHaveCount(0);
    await expect(crumbsOf(page).getByRole("link")).toHaveCount(4);
  });

  test("arrow keys move between folder cards", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const first = card(page, "2");
    await expect(first).toBeVisible();
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(card(page, "10")).toBeFocused();
    await page.keyboard.press("End");
    await expect(card(page, "Vacances")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(first).toBeFocused();
    // Only one card in the tab order.
    await expect(page.locator('[data-grid-item][tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/f/${tree.dix.id}`);
  });
});

test.describe("mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile layout");

  test("deep folders get a collapsed breadcrumb with a menu", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/f/${tree.osaka.id}`);
    const header = page.getByRole("banner");
    await expect(header).toContainText("Osaka et la baie");
    await expect(header).toContainText("Vide");
    await expect(
      header.getByRole("link", { name: "Retour à Japon, printemps des cerisiers" }),
    ).toBeVisible();

    const crumbs = crumbsOf(page);
    await expect(crumbs).toBeVisible();
    await expect(crumbs.getByRole("link", { name: "Mes photos" })).toBeVisible();
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Osaka et la baie");
    await crumbs.getByRole("button", { name: /dossiers? masqués?/ }).click();
    await page.getByRole("menuitem", { name: "2025" }).click();
    await expect(page).toHaveURL(`/f/${tree.annee.id}`);
    await expectNoHorizontalScroll(page);
  });

  test("two-column cards and no horizontal scroll from 360 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    const first = await card(page, "2").boundingBox();
    const second = await card(page, "10").boundingBox();
    // Same row (up to the page's fade-in, still moving by a fraction of a pixel).
    expect(Math.abs((first?.y ?? 0) - (second?.y ?? 100))).toBeLessThan(2);
    expect(first && second && second.x > first.x).toBe(true);
    // The root and its children: the back button says where it goes, no breadcrumb strip.
    await expect(crumbsOf(page)).toHaveCount(0);
    await card(page, "Vacances").click();
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Retour à Mes photos" }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
