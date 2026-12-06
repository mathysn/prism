import { type Page, expect, test } from "@playwright/test";
import { demoMediaId, mockApi, tree } from "./mock-api";

const kyoto = tree.kyoto.id;

function grid(page: Page, folder: string) {
  return page.getByRole("list", { name: `Photos et vidéos de ${folder}` });
}

function tileLink(page: Page, folder: string, filename: string) {
  return grid(page, folder).getByRole("link", { name: filename });
}

const viewer = (page: Page) => page.getByRole("dialog");
const position = (page: Page) => page.getByTestId("viewer-position");
const frame = (page: Page) => page.locator("[data-viewer-frame]");

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Records, frame by frame, where the viewer's picture is drawn (with its clip). */
async function recordFrames(page: Page) {
  await page.evaluate(() => {
    const win = window as unknown as { __frames: Rect[]; __recording: boolean };
    win.__frames = [];
    win.__recording = true;
    const tick = () => {
      const element = document.querySelector("[data-viewer-frame]");
      if (element) {
        const box = element.getBoundingClientRect();
        // What shows: the box minus the clip (in the element's pixels, scaled).
        const scale = box.width / (element as HTMLElement).offsetWidth;
        const inset = /inset\(([\d.]+)px ([\d.]+)px/.exec(getComputedStyle(element).clipPath);
        const top = Number(inset?.[1] ?? 0) * scale;
        const side = Number(inset?.[2] ?? 0) * scale;
        win.__frames.push({
          x: box.x + side,
          y: box.y + top,
          width: box.width - 2 * side,
          height: box.height - 2 * top,
        });
      }
      if (win.__recording) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return async () =>
    page.evaluate(() => {
      const win = window as unknown as { __frames: Rect[]; __recording: boolean };
      win.__recording = false;
      return win.__frames;
    });
}

function expectNear(actual: Rect | undefined, expected: Rect | null, tolerance = 4) {
  expect(actual).toBeDefined();
  expect(expected).not.toBeNull();
  if (!actual || !expected) return;
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(actual[key] - expected[key])).toBeLessThanOrEqual(tolerance);
  }
}

test("grows out of its tile, and goes back into it on Escape", async ({ page, isMobile }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${kyoto}`);
  const tile = tileLink(page, "Kyoto", "IMG_0002.jpg");
  await expect(tile).toBeVisible();
  const tileBox = await tile.boundingBox();

  const frames = await recordFrames(page);
  await tile.click();
  await expect(page).toHaveURL(`/f/${kyoto}/m/${demoMediaId(kyoto, 1)}`);
  await expect(viewer(page)).toHaveAccessibleName("IMG_0002.jpg");
  await expect(position(page)).toHaveText(/^2 \/ 86 · \d+ \p{L}+ \d{4}$/u);
  await expect(frame(page).locator('img[data-preview="preview_avif"]')).toHaveCSS("opacity", "1");
  await page.waitForTimeout(400);
  const opening = await frames();
  // First drawn over the tile, then the whole photo (4:3), fitted to the screen. (The
  // recorder runs before Motion in a frame: its first look may predate the first step.)
  const final = await frame(page).boundingBox();
  expectNear(opening.at(-1), final, 1);
  const moving = opening.filter((rect) => Math.abs(rect.width - (final?.width ?? 0)) > 1);
  expectNear(moving[0], tileBox);
  expect(moving.length).toBeGreaterThan(3);
  expect(final?.width ?? 0).toBeGreaterThan(tileBox?.width ?? 0);
  expect((final?.width ?? 0) / (final?.height ?? 1)).toBeCloseTo(4 / 3, 1);

  const closing = await recordFrames(page);
  if (isMobile) await page.getByRole("button", { name: "Fermer" }).click();
  else await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`/f/${kyoto}`);
  await expect(viewer(page)).toHaveCount(0);
  // Last drawn over the tile; the focus is back on it.
  expectNear((await closing()).at(-1), await tile.boundingBox());
  await expect(tile).toBeFocused();
});

test("walks the folder in the grid's order: arrow keys, buttons, film strip", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Arrow keys, buttons and the film strip are the desktop's");
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${tree.deux.id}`);
  // By name, the video (VID_0006) goes last: the viewer skips it too.
  await page
    .getByRole("radiogroup", { name: "Trier les photos et vidéos" })
    .getByRole("radio", { name: "Nom" })
    .click();
  await tileLink(page, "2", "IMG_0005.jpg").click();
  await expect(position(page)).toContainText("5 / 12");
  await expect(viewer(page)).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("IMG_0007.jpg");
  await expect(position(page)).toContainText("6 / 12");
  await expect(page).toHaveURL(`/f/${tree.deux.id}/m/${demoMediaId(tree.deux.id, 6)}`);

  await page.getByRole("button", { name: "Média précédent" }).click();
  await expect(viewer(page)).toHaveAccessibleName("IMG_0005.jpg");

  // The film strip: the media around, the current one marked.
  const strip = page.getByRole("navigation", { name: "Pellicule" });
  await expect(strip.locator('[aria-current="true"]')).toHaveAccessibleName("IMG_0005.jpg");
  await strip.getByRole("button", { name: "IMG_0008.jpg" }).click();
  await expect(viewer(page)).toHaveAccessibleName("IMG_0008.jpg");
  await expect(position(page)).toContainText("7 / 12");

  // Ends of the folder: no further.
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("VID_0006.mp4");
  await expect(position(page)).toContainText("12 / 12");
  await expect(page.getByRole("button", { name: "Média suivant" })).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("VID_0006.mp4");
});

test("shows the thumbnail until the preview loads, and loads the neighbors ahead", async ({
  page,
}) => {
  const api = await mockApi(page, { signedIn: true, holdPreviews: true });
  await page.goto(`/f/${kyoto}`);
  await tileLink(page, "Kyoto", "IMG_0005.jpg").click();
  const id = (i: number) => demoMediaId(kyoto, i);

  // The thumbnail, stretched to the photo's size, while the preview loads.
  await expect(frame(page).locator('img[src*="/thumb"]')).toBeVisible();
  await expect(frame(page).locator("img[data-preview]")).toHaveCSS("opacity", "0");
  // The two media on each side: details, then their previews (the poster of the video).
  for (const i of [2, 3, 5, 6]) {
    await expect.poll(() => api.detailRequests().map((request) => request.id)).toContain(id(i));
    const picture = i === 5 ? "poster" : "preview_avif";
    await expect.poll(() => api.thumbRequests()).toContain(`/mock-s3/derived/${id(i)}/${picture}`);
  }
  expect(api.detailRequests().every((request) => request.sort === "date")).toBe(true);

  api.releasePreviews();
  await expect(frame(page).locator("img[data-preview]")).toHaveCSS("opacity", "1");
  await expect(frame(page).locator('img[src*="/thumb"]')).toHaveCount(0);

  // The next one (a video: its poster) is already there and shows at once.
  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("VID_0006.mp4");
  await expect(frame(page).locator('img[data-preview="poster"]')).toHaveCSS("opacity", "1");
});

test("has its own address: opened directly, reloaded, walked with the back button", async ({
  page,
}) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${kyoto}/m/${demoMediaId(kyoto, 10)}`);
  await expect(viewer(page)).toHaveAccessibleName("IMG_0011.jpg");
  await expect(position(page)).toContainText("11 / 86");
  await page.reload();
  await expect(viewer(page)).toHaveAccessibleName("IMG_0011.jpg");

  // Opened directly: closing goes to its folder.
  await page.getByRole("button", { name: "Fermer" }).click();
  await expect(page).toHaveURL(`/f/${kyoto}`);
  await expect(viewer(page)).toHaveCount(0);

  // From the grid, then two media further: Back closes, Forward reopens the last one.
  await tileLink(page, "Kyoto", "IMG_0001.jpg").click();
  await expect(viewer(page)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("IMG_0002.jpg");
  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("IMG_0003.jpg");
  await page.goBack();
  await expect(page).toHaveURL(`/f/${kyoto}`);
  await expect(viewer(page)).toHaveCount(0);
  await page.goForward();
  await expect(viewer(page)).toHaveAccessibleName("IMG_0003.jpg");
});

test("opens the media of the root under /f/root, and an unknown media says so", async ({
  page,
}) => {
  await mockApi(page, { signedIn: true, mediaCounts: { root: 3 } });
  await page.goto("/");
  await tileLink(page, "Mes photos", "IMG_0002.jpg").click();
  await expect(page).toHaveURL(`/f/root/m/${demoMediaId(tree.root.id, 1)}`);
  await expect(position(page)).toContainText("2 / 3");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/");

  await page.goto(`/f/${kyoto}/m/10000000-0000-4000-8000-000000000999`);
  await expect(page.getByRole("heading", { name: "Ce média est introuvable" })).toBeVisible();
  await page.getByRole("button", { name: "Retour au dossier" }).click();
  await expect(page).toHaveURL(`/f/${kyoto}`);
});

/** A swipe on the viewer, by mouse: the viewer follows any pointer. */
async function swipe(page: Page, dx: number, dy: number) {
  const size = page.viewportSize() ?? { width: 400, height: 800 };
  const x = size.width / 2;
  const y = size.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test("swipes to the next and previous media, and down to close", async ({ page }) => {
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${kyoto}`);
  await tileLink(page, "Kyoto", "IMG_0003.jpg").click();
  await expect(frame(page).locator("img[data-preview]")).toHaveCSS("opacity", "1");
  await page.waitForTimeout(350);

  await swipe(page, -200, 10);
  await expect(viewer(page)).toHaveAccessibleName("IMG_0004.jpg");
  await swipe(page, 200, -10);
  await expect(viewer(page)).toHaveAccessibleName("IMG_0003.jpg");
  // A short slow move springs back.
  await swipe(page, -16, 0);
  await page.waitForTimeout(300);
  await expect(viewer(page)).toHaveAccessibleName("IMG_0003.jpg");

  await swipe(page, 0, 260);
  await expect(page).toHaveURL(`/f/${kyoto}`);
  await expect(viewer(page)).toHaveCount(0);
});

test("opens, walks and closes without movement when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, { signedIn: true });
  await page.goto(`/f/${kyoto}`);
  const frames = await recordFrames(page);
  await tileLink(page, "Kyoto", "IMG_0002.jpg").click();
  await expect(viewer(page)).toBeFocused();
  await page.waitForTimeout(400);
  // Never anywhere but its place: no growing out of the tile.
  const final = await frame(page).boundingBox();
  for (const rect of await frames()) expectNear(rect, final, 1);

  await page.keyboard.press("ArrowRight");
  await expect(viewer(page)).toHaveAccessibleName("IMG_0003.jpg");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`/f/${kyoto}`);
});
