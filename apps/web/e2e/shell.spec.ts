import { type Page, expect, test } from "@playwright/test";
import { mockApi, openAccount, signIn } from "./mock-api";

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("protected routes", () => {
  test("send to sign-in, then back to the page asked for", async ({ page }) => {
    await mockApi(page);
    await page.goto("/quelque/part?tri=nom");
    await expect(page).toHaveURL("/connexion?suite=%2Fquelque%2Fpart%3Ftri%3Dnom");
    await expect(page).toHaveTitle("Connexion · Prism");

    await signIn(page);
    await expect(page).toHaveURL("/quelque/part?tri=nom");
    await expect(page.getByRole("heading", { name: "Cette page n'existe pas" })).toBeVisible();
    await page.getByRole("link", { name: "Retour à mes photos", exact: true }).click();
    await expect(page).toHaveURL("/");
    await expect(page).toHaveTitle("Mes photos · Prism");
  });

  test("skip the sign-in page when already signed in", async ({ page }) => {
    await mockApi(page, { signedIn: true });
    await page.goto("/connexion?suite=%2Fnulle-part");
    await expect(page).toHaveURL("/nulle-part");
  });

  test("never send outside the app after signing in", async ({ page }) => {
    await mockApi(page);
    await page.goto("/connexion?suite=%2F%2Fevil.example");
    await signIn(page);
    await expect(page).toHaveURL("/");
  });

  test("show an error with a retry when the API is down", async ({ page }) => {
    const api = await mockApi(page, { signedIn: true, apiDown: true });
    await page.goto("/");
    // After the first try and two retries (1 s, then 2 s).
    await expect(page.getByRole("heading", { name: "Prism ne répond pas" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Le serveur a rencontré une erreur.")).toBeVisible();
    api.setApiDown(false);
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(page.getByRole("heading", { name: "Tes dossiers arrivent ici" })).toBeVisible();
  });
});

test.describe("layout", () => {
  test("desktop: sidebar, glass top bar with breadcrumb, Importer and account", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "desktop layout");
    await mockApi(page, { signedIn: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const sidebar = page.getByRole("complementary", { name: "Barre latérale" });
    await expect(sidebar).toBeVisible();
    expect((await sidebar.boundingBox())?.width).toBe(248);
    await expect(sidebar.getByRole("link", { name: "Mes photos" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const header = page.getByRole("banner");
    expect((await header.boundingBox())?.height).toBe(60);
    const crumbs = header.getByRole("navigation", { name: "Fil d'Ariane" });
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Mes photos");
    await expect(header.getByRole("button", { name: "Importer" })).toBeVisible();
    await expect(header.getByRole("button", { name: "Compte de Mathys Nourry" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navigation principale" })).toHaveCount(1);
  });

  test("tablet: the sidebar becomes a 64 px rail with tooltips", async ({ page, isMobile }) => {
    test.skip(isMobile, "pointer layout");
    await mockApi(page, { signedIn: true });
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/");

    const sidebar = page.getByRole("complementary", { name: "Barre latérale" });
    expect((await sidebar.boundingBox())?.width).toBe(64);
    const link = sidebar.getByRole("link", { name: "Mes photos" });
    await link.hover();
    await expect(page.getByRole("tooltip", { name: "Mes photos" })).toBeVisible();
  });

  test("mobile: title bar, TabBar and no horizontal scroll from 360 px", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "mobile layout");
    await mockApi(page, { signedIn: true });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");

    await expect(page.getByRole("complementary", { name: "Barre latérale" })).toBeHidden();
    const header = page.getByRole("banner");
    expect((await header.boundingBox())?.height).toBe(52);
    await expect(header).toContainText("Mes photos");
    await expect(header.getByRole("navigation", { name: "Fil d'Ariane" })).toBeHidden();

    const tabBar = page.getByRole("navigation", { name: "Navigation principale" });
    await expect(tabBar).toBeVisible();
    await expect(tabBar.getByRole("link", { name: "Dossiers" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(tabBar.getByRole("button", { name: "Importer" })).toBeVisible();
    const box = await tabBar.getByRole("button", { name: "Plus" }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalScroll(page);

    await page.goto("/un/chemin/qui/n/existe/pas/du/tout");
    await expect(
      page.getByRole("link", { name: "Retour à Mes photos", exact: true }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("keyboard: skip link goes to the content", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard");
    await mockApi(page, { signedIn: true });
    await page.goto("/");
    await expect(page.getByRole("banner")).toBeVisible();
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Aller au contenu" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#contenu")).toBeFocused();
  });
});

test.describe("theme", () => {
  test("follows the system", async ({ page }) => {
    await mockApi(page, { signedIn: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute(
      "content",
      "#f6f7fa",
    );
  });

  test("keeps a manual choice from the account menu", async ({ page, isMobile }) => {
    await mockApi(page, { signedIn: true });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");

    const account = await openAccount(page, isMobile);
    await account.getByRole(isMobile ? "radio" : "menuitemradio", { name: "Sombre" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    const again = await openAccount(page, isMobile);
    const system = again.getByRole(isMobile ? "radio" : "menuitemradio", { name: "Système" });
    await expect(
      again.getByRole(isMobile ? "radio" : "menuitemradio", { name: "Sombre" }),
    ).toBeChecked();
    await system.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});

test.describe("motion", () => {
  test("pages appear at once with prefers-reduced-motion", async ({ page }) => {
    await mockApi(page, { signedIn: true });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/nulle-part");
    await page.getByRole("link", { name: "Retour à mes photos", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tes dossiers arrivent ici" })).toBeVisible();
    const content = page.locator("#contenu > div");
    const style = await content.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { opacity: computed.opacity, transform: computed.transform };
    });
    expect(style).toEqual({ opacity: "1", transform: "none" });
  });

  test("transitions stay within 300 ms", async ({ page }) => {
    await mockApi(page, { signedIn: true });
    await page.goto("/");
    const durations = await page.evaluate(() =>
      [...document.querySelectorAll("*")].flatMap((element) =>
        getComputedStyle(element)
          .transitionDuration.split(",")
          .map((value) => parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000)),
      ),
    );
    expect(Math.max(...durations)).toBeLessThanOrEqual(300);
  });
});

test.describe("PWA", () => {
  test("links a valid manifest with its icons", async ({ page, request }) => {
    await mockApi(page);
    await page.goto("/connexion");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );

    const manifest = (await (await request.get("/manifest.webmanifest")).json()) as {
      name: string;
      display: string;
      start_url: string;
      icons: { src: string; sizes: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({ name: "Prism", display: "standalone", start_url: "/" });
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual(
      expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]),
    );
    for (const icon of manifest.icons) {
      const response = await request.get(icon.src);
      expect(response.status(), icon.src).toBe(200);
    }
    expect((await request.get("/icons/apple-touch-icon.png")).status()).toBe(200);
  });

  test("is installable in Chromium", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "CDP check");
    await mockApi(page);
    await page.goto("/connexion");
    const cdp = await page.context().newCDPSession(page);
    const { installabilityErrors } = (await cdp.send("Page.getInstallabilityErrors")) as {
      installabilityErrors: { errorId: string }[];
    };
    expect(installabilityErrors).toEqual([]);
  });
});
