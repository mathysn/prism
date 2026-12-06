import { readFile } from "node:fs/promises";
import { type Server, createServer } from "node:http";
import { expect, test } from "@playwright/test";
import { mockApi, tree } from "./mock-api";

/**
 * Scrolling a grid of 10 000 media (US-16): frame times measured in the page
 * while it scrolls at a steady fast pace, then with jumps (scroll bar
 * dragged), with Chromium's own counters (layout, style, script). Run on
 * demand against the production build, the numbers depend on the machine:
 *   cd apps/web && pnpm exec vite build && pnpm exec vite preview --port 5173
 *   PRISM_PERF=1 pnpm exec playwright test grid-performance --project=desktop
 */
test.skip(!process.env.PRISM_PERF, "Measure on demand: PRISM_PERF=1");

const COUNT = 10_000;

/** A photo-like 400 × 600 WebP of 40 kB, the size of the worker's thumbnails. */
const THUMB = new URL("./fixtures/thumb.webp", import.meta.url);

/** S3 stand-in: every thumbnail URL answers the same WebP, cached like a signed URL. */
let server: Server;
let origin = "";
test.beforeAll(async () => {
  const body = await readFile(THUMB);
  server = createServer((_request, response) => {
    response.writeHead(200, {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=600, immutable",
    });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  origin = typeof address === "object" && address ? `http://127.0.0.1:${address.port}` : "";
});
test.afterAll(() => {
  server.close();
});

interface FrameStats {
  frames: number;
  fps: number;
  p95: number;
  worst: number;
  /** Frames over 1.5 × 16.7 ms: one frame missed at 60 Hz. */
  dropped: number;
}

test("scrolls a grid of 10 000 media at 60 frames per second", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await mockApi(page, { signedIn: true, mediaCounts: { japon: COUNT }, thumbsOrigin: origin });
  await page.goto(`/f/${tree.japon.id}`);
  const grid = page.getByRole("list", {
    name: "Photos et vidéos de Japon, printemps des cerisiers",
  });
  await expect(grid.getByRole("listitem").first()).toBeVisible();
  // Every page loaded first: the measure is about drawing, not the mocked network.
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(grid.getByRole("listitem").filter({ hasText: "IMG_10000.jpg" })).toBeVisible({
    timeout: 60_000,
  });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(500);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () =>
    Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]),
    );

  /** Scrolls `step` px a frame for `frames` frames; frame times from requestAnimationFrame. */
  const scroll = (step: number, frames: number) =>
    page.evaluate(
      ([stepPx, frameCount]) =>
        new Promise<FrameStats>((resolve) => {
          const deltas: number[] = [];
          let last = performance.now();
          const tick = (now: number) => {
            deltas.push(now - last);
            last = now;
            window.scrollBy(0, stepPx);
            if (deltas.length < frameCount) requestAnimationFrame(tick);
            else {
              const sorted = [...deltas].sort((a, b) => a - b);
              const total = deltas.reduce((sum, value) => sum + value, 0);
              resolve({
                frames: deltas.length,
                fps: Math.round((deltas.length / total) * 1000 * 10) / 10,
                p95: Math.round((sorted[Math.floor(sorted.length * 0.95)] ?? 0) * 10) / 10,
                worst: Math.round((sorted.at(-1) ?? 0) * 10) / 10,
                dropped: deltas.filter((value) => value > 25).length,
              });
            }
          };
          requestAnimationFrame((now) => {
            last = now;
            requestAnimationFrame(tick);
          });
        }),
      [step, frames] as const,
    );

  const browser = page.context().browser();
  if (process.env.PRISM_TRACE)
    await browser?.startTracing(page, { path: "/tmp/grid-trace.json", screenshots: false });
  const before = await metrics();
  // A fast flick: 3 000 px a second for 10 s (about 2 500 rows on a wide screen).
  const steady = await scroll(50, 600);
  // Scroll bar dragged: 400 px a frame, new rows every frame.
  const jumps = await scroll(400, 180);
  const after = await metrics();
  if (process.env.PRISM_TRACE) await browser?.stopTracing();

  const report = {
    media: COUNT,
    viewport: page.viewportSize(),
    drawnTiles: await grid.getByRole("listitem").count(),
    steady,
    jumps,
    chromium: {
      layoutMs: Math.round(((after.LayoutDuration ?? 0) - (before.LayoutDuration ?? 0)) * 1000),
      styleMs: Math.round(
        ((after.RecalcStyleDuration ?? 0) - (before.RecalcStyleDuration ?? 0)) * 1000,
      ),
      scriptMs: Math.round(((after.ScriptDuration ?? 0) - (before.ScriptDuration ?? 0)) * 1000),
      nodes: after.Nodes,
      jsHeapMb: Math.round((after.JSHeapUsedSize ?? 0) / 1024 / 1024),
    },
  };
  console.log(JSON.stringify(report, null, 2));
  await testInfo.attach("grid-performance.json", {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });
  expect(steady.fps).toBeGreaterThanOrEqual(55);
  expect(report.drawnTiles).toBeLessThan(250);
});
