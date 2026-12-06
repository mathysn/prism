import { type Page, expect, test } from "@playwright/test";
import {
  cutServerEvents,
  demoMediaId,
  emitServerEvent,
  mockApi,
  serverEventStreams,
  tree,
} from "./mock-api";

const folderId = tree.famille.id;
// Famille holds IMG_0001.jpg to IMG_0003.jpg (index 0 to 2).
const first = demoMediaId(folderId, 0);
const second = demoMediaId(folderId, 1);
const third = demoMediaId(folderId, 2);
const UNREADABLE =
  "Cette photo n'a pas pu être lue : le fichier est abîmé ou son format n'est pas pris en charge.";

function grid(page: Page) {
  return page.getByRole("list", { name: "Photos et vidéos de Famille" });
}

function tile(page: Page, filename: string) {
  return grid(page).getByRole("listitem").filter({ hasText: filename });
}

/** The « Traitements » button of the top bar (desktop and mobile). */
function processingButton(page: Page) {
  return page.getByRole("banner").getByRole("button", { name: /^Traitements/ });
}

/** Opens the panel: a popover on desktop, a Sheet on mobile. */
async function openPanel(page: Page) {
  await processingButton(page).click();
  const panel = page.getByRole("dialog", { name: "Traitements" });
  await expect(panel).toBeVisible();
  return panel;
}

test("updates the tiles live: waiting, running with its progress, ready in a fade, failed", async ({
  page,
}) => {
  const api = await mockApi(page, { signedIn: true });
  for (const id of [first, second, third]) api.setMediaStatus(id, "pending");
  await page.goto(`/f/${folderId}`);

  await expect(tile(page, "IMG_0001.jpg")).toContainText("En attente");
  await expect(processingButton(page)).toHaveAccessibleName("Traitements : 3 en cours");
  await expect.poll(async () => (await serverEventStreams(page)).open).toBe(1);
  const requestsBefore = api.requestCounts().media;

  // The worker starts the first photo and reports its progress.
  api.setMediaStatus(first, "processing");
  await emitServerEvent(page, {
    type: "media.status",
    mediaId: first,
    folderId,
    status: "processing",
    error: null,
  });
  await emitServerEvent(page, {
    type: "media.progress",
    mediaId: first,
    folderId,
    percent: 42,
    current: null,
    playable: false,
  });
  await expect(tile(page, "IMG_0001.jpg")).toContainText("Traitement42 %");

  // It is ready: the tile reveals its blurhash, then its thumbnail, without a reload of the page.
  api.setMediaStatus(first, "ready");
  await emitServerEvent(page, {
    type: "media.status",
    mediaId: first,
    folderId,
    status: "ready",
    error: null,
  });
  await expect(tile(page, "IMG_0001.jpg")).toHaveAttribute("data-status", "ready");
  await expect(tile(page, "IMG_0001.jpg").locator("img")).toHaveCSS("opacity", "1");
  await expect(tile(page, "IMG_0001.jpg")).not.toContainText("Traitement");
  // The grid is reloaded once for the blurhash and the thumbnail, not the page.
  await expect.poll(() => api.requestCounts().media).toBe(requestsBefore + 1);

  // The second one fails: Échec, its reason and « Relancer » on the tile.
  api.setMediaStatus(second, "error", UNREADABLE);
  await emitServerEvent(page, {
    type: "media.status",
    mediaId: second,
    folderId,
    status: "error",
    error: UNREADABLE,
  });
  await expect(tile(page, "IMG_0002.jpg")).toContainText("Échec");
  await expect(tile(page, "IMG_0002.jpg")).toHaveAttribute("title", UNREADABLE);
  await expect(processingButton(page)).toHaveAccessibleName("Traitements : 1 en cours, 1 échec");

  // Relancer from the tile: back to « En attente » at once.
  await tile(page, "IMG_0002.jpg").getByRole("button", { name: "Relancer IMG_0002.jpg" }).click();
  await expect(tile(page, "IMG_0002.jpg")).toContainText("En attente");
  expect(api.retried()).toEqual([second]);
  await expect(processingButton(page)).toHaveAccessibleName("Traitements : 2 en cours");
});

test("lists the processing in the panel and relaunches a failed media", async ({ page }) => {
  const api = await mockApi(page, { signedIn: true });
  api.setMediaStatus(first, "processing");
  api.setMediaStatus(second, "pending");
  api.setMediaStatus(third, "error", UNREADABLE);
  await page.goto(`/f/${tree.vacances.id}`);
  await expect(processingButton(page)).toHaveAccessibleName("Traitements : 2 en cours, 1 échec");
  await expect.poll(async () => (await serverEventStreams(page)).open).toBe(1);

  const panel = await openPanel(page);
  await expect(panel.getByText("2 en cours")).toBeVisible();
  const running = panel.getByRole("list", { name: "Traitements en cours" }).getByRole("listitem");
  await expect(running).toHaveCount(2);
  await expect(running.nth(0)).toContainText("Famille/IMG_0001.jpg");
  await expect(running.nth(1)).toContainText("Famille/IMG_0002.jpg");
  await expect(running.nth(1)).toContainText("En file");

  // Live progress of the running one, from the stream.
  await emitServerEvent(page, {
    type: "media.progress",
    mediaId: first,
    folderId,
    percent: 62,
    current: null,
    playable: false,
  });
  await expect(running.nth(0)).toContainText("aperçus");
  await expect(running.nth(0)).toContainText("62 %");
  await expect(running.nth(0).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "62");

  const errors = panel.getByRole("list", { name: "Médias en échec" }).getByRole("listitem");
  await expect(panel.getByText("Erreurs · 1")).toBeVisible();
  await expect(errors).toHaveCount(1);
  await expect(errors.first()).toContainText(UNREADABLE);
  await errors.first().getByRole("button", { name: "Relancer IMG_0003.jpg" }).click();
  expect(api.retried()).toEqual([third]);
  await expect(panel.getByText("Erreurs · 1")).toBeHidden();
  await expect(running).toHaveCount(3);
  await expect(panel.getByText("3 en cours")).toBeVisible();

  // Everything done: « Tout est prêt » and no dot on the button.
  for (const id of [first, second, third]) {
    api.setMediaStatus(id, "ready");
    await emitServerEvent(page, {
      type: "media.status",
      mediaId: id,
      folderId,
      status: "ready",
      error: null,
    });
  }
  await expect(panel.getByText("Tout est prêt")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(processingButton(page)).toHaveAccessibleName("Traitements");
  await expect(processingButton(page).getByTestId("processing-dot")).toHaveCount(0);
});

test("reopens the stream after a cut and reloads what it shows", async ({ page }) => {
  const api = await mockApi(page, { signedIn: true });
  api.setMediaStatus(first, "processing");
  await page.goto(`/f/${folderId}`);
  await expect(tile(page, "IMG_0001.jpg")).toContainText("Traitement");
  await expect.poll(async () => (await serverEventStreams(page)).open).toBe(1);
  const before = api.requestCounts();
  const { opened } = await serverEventStreams(page);

  // The API restarts: the stream fails, and the photo finished meanwhile.
  api.setMediaStatus(first, "ready");
  await cutServerEvents(page);
  expect((await serverEventStreams(page)).open).toBe(0);

  await expect.poll(async () => (await serverEventStreams(page)).open).toBe(1);
  expect((await serverEventStreams(page)).opened).toBe(opened + 1);
  await expect(tile(page, "IMG_0001.jpg")).toHaveAttribute("data-status", "ready");
  expect(api.requestCounts().media).toBeGreaterThan(before.media);
  expect(api.requestCounts().processing).toBeGreaterThan(before.processing);
});
