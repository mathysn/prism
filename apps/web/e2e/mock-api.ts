import type { Page } from "@playwright/test";

export const user = { id: "u1", name: "Mathys Nourry", email: "mathys@exemple.fr" };
export const password = "un mot de passe solide";

export interface MockApiOptions {
  /** Start with a session cookie. */
  signedIn?: boolean;
  /** Every sign-in answers 429. */
  rateLimited?: boolean;
  /** GET /me answers 503 until `setApiDown(false)`. */
  apiDown?: boolean;
}

/** Mocked API: one account, the remaining-attempts header, and the session. */
export async function mockApi(page: Page, options: MockApiOptions = {}) {
  let signedIn = options.signedIn ?? false;
  let remaining = 5;
  let apiDown = options.apiDown ?? false;

  await page.route("/api/me", (route) => {
    if (apiDown) return route.fulfill({ status: 503, body: "Service Unavailable" });
    return signedIn
      ? route.fulfill({ json: { user } })
      : route.fulfill({
          status: 401,
          json: { error: "unauthorized", message: "Connecte-toi pour continuer." },
        });
  });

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

  return {
    setApiDown: (down: boolean) => {
      apiDown = down;
    },
  };
}

export async function signIn(page: Page) {
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

/** Opens the account menu: the avatar menu on desktop, the "Plus" sheet on mobile. */
export async function openAccount(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("button", { name: "Plus" })
      .click();
    return page.getByRole("dialog", { name: "Plus" });
  }
  await page.getByRole("button", { name: "Compte de Mathys Nourry" }).click();
  return page.getByRole("menu", { name: "Compte" });
}
