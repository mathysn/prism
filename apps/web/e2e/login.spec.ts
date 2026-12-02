import { type Page, expect, test } from "@playwright/test";

const user = { id: "u1", name: "Mathys Nourry", email: "mathys@exemple.fr" };
const password = "un mot de passe solide";

/** Mocked API: one account, the remaining-attempts header, and the session. */
async function mockApi(page: Page, options: { rateLimited?: boolean } = {}) {
  let signedIn = false;
  let remaining = 5;

  await page.route("/api/me", (route) =>
    signedIn
      ? route.fulfill({ json: { user } })
      : route.fulfill({
          status: 401,
          json: { error: "unauthorized", message: "Connecte-toi pour continuer." },
        }),
  );

  await page.route("/api/auth/sign-in/email", async (route) => {
    if (options.rateLimited || remaining === 0) {
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "42", "X-RateLimit-Remaining": "0" },
        json: { code: "TOO_MANY_ATTEMPTS" },
      });
    }
    remaining -= 1;
    const body = route.request().postDataJSON() as { email: string; password: string };
    const headers = { "X-RateLimit-Remaining": String(remaining) };
    if (body.email === user.email && body.password === password) {
      signedIn = true;
      return route.fulfill({ headers, json: { user } });
    }
    return route.fulfill({
      status: 401,
      headers,
      json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
    });
  });

  await page.route("/api/auth/sign-out", (route) => {
    signedIn = false;
    return route.fulfill({ json: { success: true } });
  });
}

const emailField = (page: Page) => page.getByLabel("Email");
const passwordField = (page: Page) => page.getByLabel("Mot de passe", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Se connecter" });

test("signs in, then signs out from the user menu", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bon retour" })).toBeVisible();

  await emailField(page).fill(user.email);
  await passwordField(page).fill(password);
  await submit(page).click();

  await expect(page.getByRole("heading", { name: "Bonjour Mathys Nourry" })).toBeVisible();
  await page.getByRole("button", { name: "Compte de Mathys Nourry" }).click();
  const menu = page.getByRole("menu", { name: "Compte" });
  await expect(menu).toContainText(user.email);
  await menu.getByRole("menuitem", { name: "Se déconnecter" }).click();

  await expect(page.getByRole("heading", { name: "Bon retour" })).toBeVisible();
});

test("validates the fields before sending", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await submit(page).click();
  await expect(page.getByText("Saisis une adresse email valide.")).toBeVisible();
  await expect(emailField(page)).toBeFocused();

  await emailField(page).fill(user.email);
  await submit(page).click();
  await expect(page.getByText("Saisis ton mot de passe.")).toBeVisible();
});

test("explains a wrong password, then the attempts left, then the pause", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await emailField(page).fill(user.email);

  const error = page.getByRole("alert");
  await passwordField(page).fill("pas le bon");
  await submit(page).click();
  await expect(error).toHaveText("Email ou mot de passe incorrect.");
  await expect(passwordField(page)).toHaveAttribute("aria-invalid", "true");

  for (let i = 0; i < 2; i++) await submit(page).click();
  await expect(error).toHaveText(
    "Email ou mot de passe incorrect. Encore 2 essais avant une pause d'une minute.",
  );

  for (let i = 0; i < 3; i++) await submit(page).click();
  await expect(error).toHaveText("Trop de tentatives. Réessaie dans 42 s.");
});

test("toggles the password visibility", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await passwordField(page).fill(password);
  await page.getByRole("button", { name: "Afficher le mot de passe" }).click();
  await expect(passwordField(page)).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Masquer le mot de passe" }).click();
  await expect(passwordField(page)).toHaveAttribute("type", "password");
});

test("closes the user menu with Escape and gives focus back", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await emailField(page).fill(user.email);
  await passwordField(page).fill(password);
  await passwordField(page).press("Enter");

  const trigger = page.getByRole("button", { name: "Compte de Mathys Nourry" });
  await trigger.click();
  await expect(page.getByRole("menuitem", { name: "Se déconnecter" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(trigger).toBeFocused();
});
