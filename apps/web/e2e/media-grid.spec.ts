import { type Page, expect, test } from "@playwright/test";
import { demoMediaId, mockApi, tree } from "./mock-api";

function grid(page: Page, folder: string) {
  return page.getByRole("list", { name: `Photos et vidéos de ${folder}` });
}

function tiles(page: Page, folder: string) {
  return grid(page, folder).getByRole("listitem");
}

/** The tile of a media, by its file name. */
function tile(page: Page, folder: string, filename: string) {
  return tiles(page, folder).filter({ hasText: filename });
}

const sortControl = (page: Page) =>
  page.getByRole("radiogroup", { name: "Trier les photos et vidéos" });

test("shows each thumbnail over its blurhash, and videos with their duration", async ({ page }) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.kyoto.id}`);

  const first = tile(page, "Kyoto", "IMG_0001.jpg");
  await expect(first.locator("canvas")).toBeAttached();
  const image = first.locator("img");
  // Loaded from S3 by its signed URL, then faded in.
  await expect(image).toHaveJSProperty("complete", true);
  await expect(image).toHaveCSS("opacity", "1");
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(api.thumbRequests()).toContain(`/mock-s3/derived/${demoMediaId(tree.kyoto.id, 0)}/thumb`);

  // The 6th is a video: its duration on the tile, said in words to screen readers.
  const video = tile(page, "Kyoto", "VID_0006.mp4");
  await expect(video.locator("[aria-hidden] .font-mono")).toHaveText(/^\d+:\d{2}$/);
  await expect(video.getByRole("link")).toHaveAccessibleName(/^VID_0006\.mp4, vidéo de \d+ min/);
});

test("draws only the rows near the screen and loads the next pages while scrolling", async ({
  page,
}) => {
  const api = await mockApi(page, { signedIn: true, mediaCounts: { japon: 2_000 } });
  await page.goto(`/f/${tree.japon.id}`);
  await expect(tile(page, "Japon, printemps des cerisiers", "IMG_0001.jpg")).toBeVisible();

  // The whole folder's height at once, a few rows in the page.
  const list = grid(page, "Japon, printemps des cerisiers");
  expect(await list.evaluate((element) => element.scrollHeight)).toBeGreaterThan(20_000);
  const drawn = await tiles(page, "Japon, printemps des cerisiers").count();
  expect(drawn).toBeGreaterThan(8);
  expect(drawn).toBeLessThan(200);
  await expect(tiles(page, "Japon, printemps des cerisiers").first()).toHaveAttribute(
    "aria-setsize",
    "2000",
  );
  expect(api.mediaQueries()[0]).toEqual({ sort: "date", limit: "120" });

  // To the bottom: the pages follow one another, the last media shows.
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(tile(page, "Japon, printemps des cerisiers", "IMG_2000.jpg")).toBeVisible({
    timeout: 15_000,
  });
  // Each page once (the first may be asked twice in development: StrictMode).
  const cursors = api.mediaQueries().map((query) => query.cursor ?? "");
  expect(new Set(cursors).size).toBe(Math.ceil(2_000 / 120));
  expect(cursors.filter((cursor) => cursor !== "").length).toBe(Math.ceil(2_000 / 120) - 1);
  expect(await tiles(page, "Japon, printemps des cerisiers").count()).toBeLessThan(200);
});

test("sorts by date or by name, remembered for each folder", async ({ page }) => {
  const api = await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.deux.id}`);
  const deux = tiles(page, "2");
  await expect(deux.first()).toContainText("IMG_0001.jpg");
  await expect(sortControl(page).getByRole("radio", { name: "Date" })).toBeChecked();

  // By name: the video (VID_) goes last, the 6th by date.
  await sortControl(page).getByRole("radio", { name: "Nom" }).click();
  await expect(sortControl(page).getByRole("radio", { name: "Nom" })).toBeChecked();
  await expect(deux.last()).toContainText("VID_0006.mp4");
  await expect(deux.nth(5)).toContainText("IMG_0007.jpg");
  expect(api.mediaQueries().at(-1)).toEqual({ sort: "name", limit: "120" });

  // Kept after a reload, for this folder only.
  await page.reload();
  await expect(sortControl(page).getByRole("radio", { name: "Nom" })).toBeChecked();
  await expect(deux.last()).toContainText("VID_0006.mp4");
  await page.goto(`/f/${tree.kyoto.id}`);
  await expect(sortControl(page).getByRole("radio", { name: "Date" })).toBeChecked();
  await expect(tiles(page, "Kyoto").first()).toContainText("IMG_0001.jpg");
});

test("moves through the grid with the arrow keys and opens a media with Enter", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A keyboard on a computer");
  await mockApi(page, { signedIn: true, mediaCounts: { kyoto: 500 } });
  await page.goto(`/f/${tree.kyoto.id}`);
  const links = grid(page, "Kyoto").getByRole("link");
  await expect(links.first()).toBeVisible();

  // One tile in the tab order.
  await expect(grid(page, "Kyoto").locator('a[tabindex="0"]')).toHaveCount(1);
  await links.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(links.nth(1)).toBeFocused();
  const columns = await grid(page, "Kyoto")
    .locator('[role="none"]')
    .first()
    .evaluate((row) => getComputedStyle(row).gridTemplateColumns.split(" ").length);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(`[data-index="${1 + columns}"] a`)).toBeFocused();

  // Page Down scrolls the grid along; the focused tile stays on screen.
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  const focused = page.locator("a:focus");
  await expect(focused).toBeInViewport();
  expect(Number(await focused.locator("xpath=..").getAttribute("data-index"))).toBeGreaterThan(
    columns * 4,
  );
  await page.keyboard.press("Home");
  await expect(page.locator('[data-index="0"] a')).toBeFocused();
  await expect(page.locator('[data-index="0"] a')).toBeInViewport();

  // Enter opens the media in the viewer (US-17).
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/f/${tree.kyoto.id}/m/${demoMediaId(tree.kyoto.id, 1)}`);
  await expect(page.getByRole("dialog", { name: "IMG_0002.jpg" })).toBeVisible();
});

test("reloads the grid when thumbnail URLs have expired", async ({ page }) => {
  await page.clock.install();
  const api = await mockApi(page, { signedIn: true, mediaCounts: { kyoto: 400 } });
  await page.goto(`/f/${tree.kyoto.id}`);
  await expect(tile(page, "Kyoto", "IMG_0001.jpg").locator("img")).toHaveCSS("opacity", "1");
  const before = api.requestCounts().media;

  // 12 minutes later, S3 refuses the URLs the page holds: scrolling reloads them.
  await page.clock.fastForward("12:00");
  api.setThumbsExpired(true);
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight / 2);
  });
  await expect.poll(() => api.requestCounts().media).toBeGreaterThan(before);

  // Not again and again while they still fail: once the last pages are in, it stops.
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await page.waitForTimeout(1_000);
  const settled = api.requestCounts().media;
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1_000);
  expect(api.requestCounts().media).toBe(settled);
});
